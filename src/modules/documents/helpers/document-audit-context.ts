import { Document } from '../document.model';

/**
 * Campos de contexto que todo evento de auditoría de un documento debe llevar:
 * vincula el evento al paciente del documento para su historial.
 */
export const documentAuditContext = (
  document: Pick<Document, 'id' | 'patientId'>,
) => ({
  entity: 'Document',
  entityId: document.id,
  patientId: document.patientId ?? null,
});
