import {
  calculateChecklistProgress,
  ChecklistProgress,
} from './case-file-checklist.calculator';

export interface RequirementLike {
  id: number;
  position: number;
  isRequired: boolean;
  allowMultiple: boolean;
  notes: string | null;
  documentTypeId: number;
  documentType?: { id: number; name: string } | null;
}

export interface AttachmentLike {
  id: number;
  requirementId: number;
  position: number;
  pageFrom: number | null;
  pageTo: number | null;
  pages?: number[] | null;
  title?: string | null;
  createdAt: Date;
  document?: Record<string, unknown> | null;
}

export interface ChecklistItem {
  requirementId: number;
  position: number;
  documentTypeId: number;
  documentTypeName: string;
  isRequired: boolean;
  allowMultiple: boolean;
  notes: string | null;
  isFulfilled: boolean;
  attachments: Array<Omit<AttachmentLike, 'requirementId'>>;
}

const byPosition = (a: { position: number }, b: { position: number }) =>
  a.position - b.position;

/** Arma el checklist ordenado (requisito → documentos adjuntos) y su avance. */
export const buildCaseFileChecklist = (
  requirements: RequirementLike[],
  attachments: AttachmentLike[],
): {
  checklist: ChecklistItem[];
  progress: ChecklistProgress;
  pendingSelectionCount: number;
} => {
  const checklist = [...requirements].sort(byPosition).map((requirement) => {
    const own = attachments
      .filter((attachment) => attachment.requirementId === requirement.id)
      .sort(byPosition);

    return {
      requirementId: requirement.id,
      position: requirement.position,
      documentTypeId: requirement.documentTypeId,
      documentTypeName:
        requirement.documentType?.name ?? 'Tipo de documento eliminado',
      isRequired: requirement.isRequired,
      allowMultiple: requirement.allowMultiple,
      notes: requirement.notes,
      isFulfilled: own.length > 0,
      attachments: own.map((attachment) => ({
        id: attachment.id,
        position: attachment.position,
        pageFrom: attachment.pageFrom,
        pageTo: attachment.pageTo,
        pages: attachment.pages ?? null,
        title: attachment.title ?? null,
        createdAt: attachment.createdAt,
        document: attachment.document,
      })),
    };
  });

  return {
    checklist,
    progress: calculateChecklistProgress(requirements, attachments),
    pendingSelectionCount: attachments.filter((attachment) =>
      Boolean(attachment.pages?.length),
    ).length,
  };
};
