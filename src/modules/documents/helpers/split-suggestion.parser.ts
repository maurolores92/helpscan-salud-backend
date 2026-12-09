export interface SplitSuggestionGroup {
  pages: number[];
  clinicalDocumentTypeId: number | null;
  title: string | null;
  confidence: number | null;
}

const toPageNumber = (value: unknown): number | null => {
  const page = Number(value);
  return Number.isInteger(page) ? page : null;
};

const toConfidence = (value: unknown): number | null => {
  const confidence = Number(value);
  return Number.isFinite(confidence)
    ? Math.max(0, Math.min(1, confidence))
    : null;
};

const toTitle = (value: unknown): string | null => {
  const title = typeof value === 'string' ? value.trim().slice(0, 150) : '';
  return title || null;
};

/** Grupo tal como lo devuelve la IA (sin validar). */
interface RawSuggestedGroup {
  startPage?: unknown;
  endPage?: unknown;
  documentTypeId?: unknown;
  title?: unknown;
  confidence?: unknown;
}

const toRawGroups = (
  parsed: Record<string, unknown> | null,
): RawSuggestedGroup[] => {
  const groups = parsed?.groups;
  if (!Array.isArray(groups)) return [];
  return groups.filter(
    (group): group is RawSuggestedGroup =>
      Boolean(group) && typeof group === 'object',
  );
};

const range = (start: number, end: number): number[] =>
  Array.from({ length: end - start + 1 }, (_, index) => start + index);

/**
 * Normaliza la respuesta de la IA a grupos válidos:
 * rangos dentro del PDF, sin hojas repetidas y con tipos que pertenezcan a la institución.
 * Las hojas que la IA no cubra quedan sin asignar (el usuario decide).
 */
export const parseSplitSuggestion = (
  parsed: Record<string, unknown> | null,
  pageCount: number,
  allowedTypeIds: Set<number>,
): SplitSuggestionGroup[] => {
  const candidates = toRawGroups(parsed)
    .map((group) => ({
      start: toPageNumber(group.startPage),
      end: toPageNumber(group.endPage ?? group.startPage),
      group,
    }))
    .filter(
      (
        item,
      ): item is { start: number; end: number; group: RawSuggestedGroup } =>
        item.start !== null && item.end !== null,
    )
    .sort((a, b) => a.start - b.start);

  const result: SplitSuggestionGroup[] = [];
  let lastAssigned = 0;
  for (const { start, end, group } of candidates) {
    const from = Math.max(start, lastAssigned + 1, 1);
    const to = Math.min(end, pageCount);
    if (from > to) continue;

    const typeId = toPageNumber(group.documentTypeId);
    result.push({
      pages: range(from, to),
      clinicalDocumentTypeId:
        typeId !== null && allowedTypeIds.has(typeId) ? typeId : null,
      title: toTitle(group.title),
      confidence: toConfidence(group.confidence),
    });
    lastAssigned = to;
  }

  return result;
};
