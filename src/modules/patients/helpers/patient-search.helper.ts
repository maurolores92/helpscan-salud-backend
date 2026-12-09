import { Op, WhereOptions } from 'sequelize';
import { QueryPatientDto } from '../dto/query-patient.dto';

const SEARCHABLE_COLUMNS = [
  'lastName',
  'firstName',
  'documentNumber',
  'clinicalRecordNumber',
  'affiliateNumber',
] as const;

/** Construye el filtro del listado de pacientes, siempre acotado a la compañía del usuario. */
export const buildPatientListWhere = (companyId: number, query: QueryPatientDto): WhereOptions => {
  const where: Record<string | symbol, unknown> = { companyId };

  if (query.healthInsurer) where.healthInsurer = { [Op.iLike]: query.healthInsurer.trim() };
  if (typeof query.isActive === 'boolean') where.isActive = query.isActive;

  const term = query.search?.trim();
  if (!term) return where;

  const pattern = `%${term}%`;
  where[Op.or] = SEARCHABLE_COLUMNS.map(column => ({ [column]: { [Op.iLike]: pattern } }));

  return where;
};
