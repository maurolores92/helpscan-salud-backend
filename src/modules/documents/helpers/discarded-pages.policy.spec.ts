import {
  diffDiscardedPages,
  excludeDiscardedPages,
  findDiscardedPagesInUse,
  normalizePages,
} from './discarded-pages.policy';

describe('discardedPagesPolicy', () => {
  it('debe devolver las hojas sin repetir y en orden', () => {
    const pages = [5, 2, 5, 1];

    const result = normalizePages(pages);

    expect(result).toEqual([1, 2, 5]);
  });

  it('debe separar las hojas recién descartadas de las restauradas', () => {
    const previous = [1, 2, 3];
    const next = [2, 3, 7];

    const result = diffDiscardedPages(previous, next);

    expect(result).toEqual({ discarded: [7], restored: [1] });
  });

  it('debe detectar las hojas que ya están asociadas a un expediente o generadas', () => {
    const usage = [
      { page: 4, caseFileId: 10 },
      { page: 9, caseFileId: null },
    ];

    const result = findDiscardedPagesInUse([4, 5, 9], usage);

    expect(result).toEqual([4, 9]);
  });

  it('debe quitar las hojas descartadas de los grupos y eliminar los que quedan vacíos', () => {
    const groups = [
      { pages: [1, 2], title: 'A' },
      { pages: [3], title: 'B' },
    ];

    const result = excludeDiscardedPages(groups, [2, 3]);

    expect(result).toEqual([{ pages: [1], title: 'A' }]);
  });

  it('debe devolver los mismos grupos si no hay hojas descartadas', () => {
    const groups = [{ pages: [1, 2] }];

    const result = excludeDiscardedPages(groups, null);

    expect(result).toBe(groups);
  });
});
