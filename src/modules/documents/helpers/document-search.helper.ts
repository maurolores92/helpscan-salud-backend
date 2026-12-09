import { ForbiddenException } from '@nestjs/common';
import { cast, col, literal, Op, where, WhereOptions } from 'sequelize';
import { Document } from '../document.model';
import { QueryDocumentDto } from '../dto/query-document.dto';
import { buildInboxCondition } from './document-inbox.filter';

const buildFullTextSearchClauses = (term: string): any[] => {
  const wildcard = `%${term}%`;
  const escapedTerm = Document.sequelize!.escape(term);

  return [
    { originalName: { [Op.iLike]: wildcard } },
    { documentType: { [Op.iLike]: wildcard } },
    { title: { [Op.iLike]: wildcard } },
    { summary: { [Op.iLike]: wildcard } },
    { rawText: { [Op.iLike]: wildcard } },
    where(cast(col('Document.extracted_data'), 'TEXT'), { [Op.iLike]: wildcard }),
    where(cast(col('Document.tags'), 'TEXT'), { [Op.iLike]: wildcard }),
    literal(
      `to_tsvector('spanish', coalesce("Document"."raw_text", '') || ' ' || coalesce("Document"."summary", '')) @@ plainto_tsquery('spanish', ${escapedTerm})`,
    ),
  ];
};

/**
 * Construye el filtro de documentos con aislamiento multitenant estricto por `companyId`
 * y búsqueda en columnas, JSONB libre (`extracted_data`) y texto completo (`raw_text`).
 */
export const buildDocumentSearchWhere = (
  companyId: number,
  query: QueryDocumentDto,
): WhereOptions<Document> => {
  const scopedCompanyId = Number(companyId);
  if (!Number.isInteger(scopedCompanyId) || scopedCompanyId <= 0) {
    throw new ForbiddenException(
      'Acceso denegado: El filtro de compañía es obligatorio para consultar documentos.',
    );
  }

  const { search, status, source, documentType, dateFrom, dateTo, userId, patientId } = query;
  const andConditions: any[] = [{ companyId: scopedCompanyId }];

  if (status) andConditions.push({ status });
  if (source) andConditions.push({ source });
  if (userId) andConditions.push({ userId });
  if (patientId) andConditions.push({ patientId });
  if (query.scope === 'inbox') andConditions.push(buildInboxCondition());

  const normalizedType = documentType?.toLowerCase().trim();
  if (normalizedType) andConditions.push({ documentType: normalizedType });

  if (dateFrom || dateTo) {
    const dateRange: Record<symbol, string> = {};
    if (dateFrom) dateRange[Op.gte] = dateFrom;
    if (dateTo) dateRange[Op.lte] = dateTo;
    andConditions.push({ documentDate: dateRange });
  }

  const cleanTerm = search?.trim();
  if (cleanTerm) {
    andConditions.push({ [Op.or]: buildFullTextSearchClauses(cleanTerm) });
  }

  return { [Op.and]: andConditions };
};
