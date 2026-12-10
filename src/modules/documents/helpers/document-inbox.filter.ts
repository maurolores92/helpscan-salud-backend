import { literal } from 'sequelize';

/**
 * Bandeja de documentos ("Por clasificar"): lo que todavía no está ubicado en un expediente.
 *
 * Un documento sale de la bandeja cuando:
 *  - tiene tipo de documento confirmado, o
 *  - está adjunto completo a un requisito de algún expediente, o
 *  - es un lote y TODAS sus hojas quedaron resueltas: asociadas (como selección de hojas pendiente
 *    de generar o dentro de un documento generado que está en un expediente) o descartadas.
 */

/** Hojas del documento ya asociadas a expedientes (selecciones + documentos generados): una fila por hoja. */
const ASSIGNED_PAGES_SQL = `
    SELECT (jsonb_array_elements_text(cfd.pages))::int AS page
      FROM case_file_documents cfd
     WHERE cfd.document_id = "Document"."id" AND cfd.pages IS NOT NULL
    UNION
    SELECT (jsonb_array_elements_text(part -> 'pages'))::int AS page
      FROM documents child
      CROSS JOIN LATERAL jsonb_array_elements(child.source_parts) AS part
     WHERE child.source_parts IS NOT NULL
       AND (part ->> 'documentId')::int = "Document"."id"
       AND EXISTS (SELECT 1 FROM case_file_documents filed WHERE filed.document_id = child.id)
    UNION
    SELECT unnest(legacy.source_pages) AS page
      FROM documents legacy
     WHERE legacy.source_parts IS NULL
       AND legacy.parent_document_id = "Document"."id"
       AND EXISTS (SELECT 1 FROM case_file_documents filed WHERE filed.document_id = legacy.id)`;

/** Hojas distintas del documento ya asociadas a expedientes. */
export const ASSIGNED_PAGE_COUNT_SQL = `(
  SELECT COUNT(DISTINCT assigned.page) FROM (${ASSIGNED_PAGES_SQL}
  ) assigned
)`;

/** Hojas distintas resueltas: asociadas a expedientes o descartadas. */
const RESOLVED_PAGE_COUNT_SQL = `(
  SELECT COUNT(DISTINCT resolved.page) FROM (${ASSIGNED_PAGES_SQL}
    UNION
    SELECT unnest("Document"."discarded_pages") AS page
  ) resolved
)`;

const WHOLE_DOCUMENT_FILED_SQL = `EXISTS (
  SELECT 1 FROM case_file_documents whole
   WHERE whole.document_id = "Document"."id" AND whole.pages IS NULL
)`;

/** Condición SQL de la bandeja "Por clasificar". */
export const buildInboxCondition = () =>
  literal(`(
    "Document"."clinical_document_type_id" IS NULL
    AND NOT ${WHOLE_DOCUMENT_FILED_SQL}
    AND ${RESOLVED_PAGE_COUNT_SQL} < GREATEST(COALESCE("Document"."page_count", 1), 1)
  )`);

/** Atributo calculado para el listado: cuántas hojas del documento ya están asociadas. */
export const assignedPageCountAttribute = (): [
  ReturnType<typeof literal>,
  string,
] => [literal(ASSIGNED_PAGE_COUNT_SQL), 'assignedPageCount'];
