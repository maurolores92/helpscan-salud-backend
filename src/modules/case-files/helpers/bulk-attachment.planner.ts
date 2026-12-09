export interface BulkAttachmentCandidate {
  id: number;
  patientId: number | null;
}

export interface BulkAttachmentPlan {
  /** Documentos a adjuntar, en el orden recibido. */
  toAttach: number[];
  /** Ya estaban adjuntos a este requisito: se ignoran. */
  alreadyAttached: number[];
  /** No están asociados al paciente del expediente: bloquean la operación. */
  wrongPatient: number[];
  /** El requisito admite un solo documento y quedaría con más de uno. */
  exceedsSingle: boolean;
}

/**
 * Decide qué documentos se adjuntan a un requisito.
 * Regla: el documento debe estar asociado antes al paciente del expediente.
 */
export const planBulkAttachment = (params: {
  documents: BulkAttachmentCandidate[];
  caseFilePatientId: number;
  attachedDocumentIds: number[];
  allowMultiple: boolean;
}): BulkAttachmentPlan => {
  const attached = new Set(params.attachedDocumentIds);
  const alreadyAttached = params.documents
    .filter((document) => attached.has(document.id))
    .map((document) => document.id);
  const pending = params.documents.filter(
    (document) => !attached.has(document.id),
  );
  const wrongPatient = pending
    .filter((document) => document.patientId !== params.caseFilePatientId)
    .map((document) => document.id);
  const toAttach = pending.map((document) => document.id);

  return {
    toAttach,
    alreadyAttached,
    wrongPatient,
    exceedsSingle: !params.allowMultiple && attached.size + toAttach.length > 1,
  };
};
