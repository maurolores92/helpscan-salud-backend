import { CaseFile } from '../models/case-file.model';

/**
 * Campos de contexto que todo evento de auditoría de un expediente debe llevar:
 * vincula el evento al expediente y a su paciente para los historiales.
 */
export const caseFileAuditContext = (
  caseFile: Pick<CaseFile, 'id' | 'patientId'>,
) => ({
  entity: 'CaseFile',
  entityId: caseFile.id,
  caseFileId: caseFile.id,
  patientId: caseFile.patientId,
});
