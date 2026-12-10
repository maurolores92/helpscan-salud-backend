export interface PageSelectionInput {
  requirementId: number;
  pages: number[];
}

/** Quita hojas repetidas dentro de una selección, conservando el orden elegido. */
export const uniquePages = (pages: number[]): number[] => [...new Set(pages)];

/** Primera hoja que aparece en más de una selección (una hoja pertenece a un solo documento). */
export const findSharedPage = (
  selections: PageSelectionInput[],
): number | undefined => {
  const seen = new Set<number>();
  for (const selection of selections) {
    for (const page of uniquePages(selection.pages)) {
      if (seen.has(page)) return page;
      seen.add(page);
    }
  }

  return undefined;
};

/** Primera hoja fuera del rango del PDF (si se conoce su cantidad de hojas). */
export const findPageOutOfRange = (
  selections: PageSelectionInput[],
  pageCount: number | null,
): number | undefined => {
  if (!pageCount) return undefined;

  return selections
    .flatMap((selection) => selection.pages)
    .find((page) => page < 1 || page > pageCount);
};

/** Primera hoja seleccionada que fue descartada del lote. */
export const findDiscardedPage = (
  selections: PageSelectionInput[],
  discardedPages: number[] | null,
): number | undefined => {
  if (!discardedPages?.length) return undefined;
  const discarded = new Set(discardedPages);

  return selections
    .flatMap((selection) => selection.pages)
    .find((page) => discarded.has(page));
};

/**
 * Agrupa las selecciones pendientes en los documentos a generar:
 * si el requisito admite varios documentos, cada selección es un documento;
 * si no, todas sus selecciones (de uno o varios lotes) se unen en un único PDF.
 */
export const groupSelectionsIntoDocuments = <
  T extends { requirementId: number },
>(
  selections: T[],
  allowsMultiple: (requirementId: number) => boolean,
): T[][] => {
  const byRequirement = new Map<number, T[]>();
  selections.forEach((selection) =>
    byRequirement.set(selection.requirementId, [
      ...(byRequirement.get(selection.requirementId) ?? []),
      selection,
    ]),
  );

  return [...byRequirement.entries()].flatMap(([requirementId, items]) =>
    allowsMultiple(requirementId) ? items.map((item) => [item]) : [items],
  );
};
