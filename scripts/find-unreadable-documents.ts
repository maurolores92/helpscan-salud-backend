/**
 * Diagnóstico (solo lectura): documentos generados al separar o unir hojas que quedaron con hojas
 * en blanco porque su lote de origen era un PDF protegido y se copió sin descifrar.
 *
 * Uso: pnpm run pdf:find-unreadable
 * No modifica nada. Para corregir un documento listado, quitalo del expediente y volvé a generarlo
 * desde el lote original (que está intacto): con el desbloqueo de PDFs protegidos sale bien.
 */
import * as dotenv from 'dotenv';
import { PDFDocument } from 'pdf-lib';
import { QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { resolveDatabaseEnv } from '../src/config/env-resolver';
import { readDocumentPdfBuffer } from '../src/modules/documents/helpers/document-file-reader.helper';
import { findUnreadablePages } from '../src/modules/documents/helpers/pdf-content-integrity.helper';

dotenv.config();

interface DerivedDocumentRow {
  id: number;
  companyId: number;
  filePath: string;
  fileName: string;
  title: string | null;
  originalName: string;
  caseFileIds: string | null;
}

const DERIVED_DOCUMENTS_SQL = `
  SELECT d.id, d.company_id AS "companyId", d.file_path AS "filePath", d.file_name AS "fileName",
         d.title, d.original_name AS "originalName",
         (SELECT string_agg(DISTINCT cfd.case_file_id::text, ', ')
            FROM case_file_documents cfd WHERE cfd.document_id = d.id) AS "caseFileIds"
    FROM documents d
   WHERE d.parent_document_id IS NOT NULL OR d.source_parts IS NOT NULL
   ORDER BY d.company_id, d.id`;

const inspect = async (row: DerivedDocumentRow): Promise<number[] | string> => {
  try {
    const pdf = await PDFDocument.load(readDocumentPdfBuffer(row));
    return findUnreadablePages(pdf);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};

const main = async () => {
  const db = resolveDatabaseEnv();
  const sequelize = new Sequelize({
    dialect: 'postgres',
    host: db.host,
    port: db.port,
    username: db.username,
    password: db.password,
    database: db.database,
    logging: false,
  });

  try {
    const rows = await sequelize.query<DerivedDocumentRow>(
      DERIVED_DOCUMENTS_SQL,
      {
        type: QueryTypes.SELECT,
      },
    );
    console.log(
      `Revisando ${rows.length} documentos generados a partir de lotes...\n`,
    );

    let affected = 0;
    for (const row of rows) {
      const result = await inspect(row);
      if (Array.isArray(result) && !result.length) continue;
      affected++;
      const where = row.caseFileIds
        ? `expedientes #${row.caseFileIds}`
        : 'sin expediente';
      const detail = Array.isArray(result)
        ? `hojas en blanco: ${result.join(', ')}`
        : `no se pudo leer: ${result}`;
      console.log(
        `• Documento #${row.id} (compañía ${row.companyId}) "${row.title || row.originalName}" · ${where} · ${detail}`,
      );
    }

    console.log(
      affected
        ? `\n${affected} documento(s) para regenerar desde su lote original.`
        : '\nNo se encontraron documentos con hojas en blanco.',
    );
  } finally {
    await sequelize.close();
  }
};

main().catch((error) => {
  console.error('Error en el diagnóstico:', error);
  process.exit(1);
});
