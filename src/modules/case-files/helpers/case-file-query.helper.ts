import { literal, Op, WhereOptions } from 'sequelize';
import { QueryCaseFileDto } from '../dto/query-case-file.dto';

const escapeLike = (value: string) =>
  value.replace(/[\\%_]/g, (char) => `\\${char}`);

/** Filtros del listado de expedientes, siempre acotados a la institución. */
/**
 * Expedientes que contienen el documento: adjunto completo, con hojas asociadas pendientes de
 * generar, o a través de documentos generados a partir de sus hojas.
 */
const buildContainsDocumentCondition = (documentId: number) => {
  const id = Number(documentId);
  return literal(`"CaseFile"."id" IN (
    SELECT cfd.case_file_id FROM case_file_documents cfd WHERE cfd.document_id = ${id}
    UNION
    SELECT cfd.case_file_id FROM case_file_documents cfd
      JOIN documents child ON child.id = cfd.document_id
     WHERE child.parent_document_id = ${id}
        OR child.source_parts @> '[{"documentId": ${id}}]'::jsonb
  )`);
};

export const buildCaseFileListWhere = (
  companyId: number,
  query: QueryCaseFileDto,
): WhereOptions => {
  const where: Record<string | symbol, unknown> = { companyId };
  if (query.patientId) where.patientId = query.patientId;
  if (query.benefitTypeId) where.benefitTypeId = query.benefitTypeId;
  if (query.status) where.status = query.status;
  if (query.documentId) where[Op.and] = [buildContainsDocumentCondition(query.documentId)];

  const search = query.search?.trim();
  if (!search) return where;

  const pattern = `%${escapeLike(search)}%`;
  where[Op.or] = [
    { '$patient.last_name$': { [Op.iLike]: pattern } },
    { '$patient.first_name$': { [Op.iLike]: pattern } },
    { '$patient.document_number$': { [Op.iLike]: pattern } },
    { authorizationNumber: { [Op.iLike]: pattern } },
  ];

  return where;
};
