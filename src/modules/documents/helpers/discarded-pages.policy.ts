/**
 * Reglas puras para descartar hojas de un lote. Descartar es lógico: el PDF no se modifica
 * y la numeración de las hojas se conserva (las selecciones de los expedientes la usan).
 */

/** Hoja del lote ya usada: en una selección de un expediente o dentro de un documento generado (`caseFileId` null). */
export interface PageUsage {
  page: number;
  caseFileId: number | null;
}

/** Hojas sin repetir y ordenadas. */
export const normalizePages = (pages: number[]): number[] =>
  [...new Set(pages)].sort((a, b) => a - b);

/** Diferencia entre la lista anterior y la nueva, para auditar qué se descartó y qué se restauró. */
export const diffDiscardedPages = (
  previous: number[],
  next: number[],
): { discarded: number[]; restored: number[] } => {
  const before = new Set(previous);
  const after = new Set(next);

  return {
    discarded: next.filter((page) => !before.has(page)),
    restored: previous.filter((page) => !after.has(page)),
  };
};

/** Hojas recién descartadas que no se pueden descartar porque ya están en uso. */
export const findDiscardedPagesInUse = (
  newlyDiscarded: number[],
  usage: PageUsage[],
): number[] => {
  const used = new Set(usage.map((item) => item.page));

  return newlyDiscarded.filter((page) => used.has(page));
};

/** Quita las hojas descartadas de grupos sugeridos y elimina los grupos que quedan vacíos. */
export const excludeDiscardedPages = <T extends { pages: number[] }>(
  groups: T[],
  discarded: number[] | null | undefined,
): T[] => {
  if (!discarded?.length) return groups;
  const removed = new Set(discarded);

  return groups
    .map((group) => ({
      ...group,
      pages: group.pages.filter((page) => !removed.has(page)),
    }))
    .filter((group) => group.pages.length > 0);
};
