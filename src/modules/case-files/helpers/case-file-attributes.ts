import { AttachmentLike, RequirementLike } from './case-file-checklist.mapper';

/** Proyecciones compartidas por el listado y el detalle de expedientes. */
export const CASE_FILE_PATIENT_ATTRIBUTES = [
  'id',
  'lastName',
  'firstName',
  'documentType',
  'documentNumber',
  'healthInsurer',
  'affiliateNumber',
];
export const CASE_FILE_DOCUMENT_ATTRIBUTES = [
  'id',
  'title',
  'originalName',
  'documentType',
  'pageCount',
  'status',
  'createdAt',
  'signedAt',
  'signatureInfo',
];

/** Forma plana del detalle (con includes) que devuelve `toJSON()`. */
export type CaseFileDetailJson = Record<string, unknown> & {
  attachments?: AttachmentLike[];
  benefitType: Record<string, unknown> & { requirements?: RequirementLike[] };
};
