/**
 * Cálculo puro del avance del checklist de un expediente:
 * un requisito se cumple cuando tiene al menos un documento adjunto,
 * y el expediente está completo cuando se cumplen todos los requisitos obligatorios.
 */

export interface ChecklistRequirementInput {
  id: number;
  position: number;
  isRequired: boolean;
}

export interface ChecklistAttachmentInput {
  requirementId: number;
}

export interface ChecklistProgress {
  requiredTotal: number;
  requiredFulfilled: number;
  optionalTotal: number;
  optionalFulfilled: number;
  /** Porcentaje (0-100) de requisitos obligatorios cumplidos. */
  percent: number;
  isComplete: boolean;
  /** Ids de requisitos obligatorios aún sin documento, en orden de entrega. */
  missingRequirementIds: number[];
}

export const countAttachmentsByRequirement = (
  attachments: ChecklistAttachmentInput[],
): Map<number, number> =>
  attachments.reduce(
    (counts, attachment) =>
      counts.set(
        attachment.requirementId,
        (counts.get(attachment.requirementId) ?? 0) + 1,
      ),
    new Map<number, number>(),
  );

export const calculateChecklistProgress = (
  requirements: ChecklistRequirementInput[],
  attachments: ChecklistAttachmentInput[],
): ChecklistProgress => {
  const counts = countAttachmentsByRequirement(attachments);
  const isFulfilled = (requirement: ChecklistRequirementInput) =>
    (counts.get(requirement.id) ?? 0) > 0;
  const ordered = [...requirements].sort((a, b) => a.position - b.position);
  const required = ordered.filter((requirement) => requirement.isRequired);
  const optional = ordered.filter((requirement) => !requirement.isRequired);

  const requiredFulfilled = required.filter(isFulfilled).length;
  const missingRequirementIds = required
    .filter((requirement) => !isFulfilled(requirement))
    .map((requirement) => requirement.id);
  const percent = required.length
    ? Math.round((requiredFulfilled / required.length) * 100)
    : 100;

  return {
    requiredTotal: required.length,
    requiredFulfilled,
    optionalTotal: optional.length,
    optionalFulfilled: optional.filter(isFulfilled).length,
    percent,
    isComplete: missingRequirementIds.length === 0,
    missingRequirementIds,
  };
};
