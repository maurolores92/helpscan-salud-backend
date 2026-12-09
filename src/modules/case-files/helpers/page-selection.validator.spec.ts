import {
  findPageOutOfRange,
  findSharedPage,
  groupSelectionsIntoDocuments,
  uniquePages,
} from './page-selection.validator';

describe('page-selection.validator', () => {
  it('uniquePages conserva el orden y quita repetidas', () => {
    expect(uniquePages([3, 1, 3, 2, 1])).toEqual([3, 1, 2]);
  });

  it('findSharedPage detecta una hoja usada en dos selecciones', () => {
    expect(
      findSharedPage([
        { requirementId: 1, pages: [1, 2] },
        { requirementId: 2, pages: [3, 2] },
      ]),
    ).toBe(2);
    expect(
      findSharedPage([
        { requirementId: 1, pages: [1, 1] },
        { requirementId: 2, pages: [2] },
      ]),
    ).toBeUndefined();
  });

  it('findPageOutOfRange ignora el control si no se conoce la cantidad de hojas', () => {
    const selections = [{ requirementId: 1, pages: [1, 9] }];
    expect(findPageOutOfRange(selections, 5)).toBe(9);
    expect(findPageOutOfRange(selections, null)).toBeUndefined();
  });

  it('groupSelectionsIntoDocuments une por requisito salvo que admita varios', () => {
    const selections = [
      { id: 1, requirementId: 10 },
      { id: 2, requirementId: 20 },
      { id: 3, requirementId: 10 },
      { id: 4, requirementId: 20 },
    ];
    const groups = groupSelectionsIntoDocuments(
      selections,
      (requirementId) => requirementId === 20,
    );
    expect(groups.map((group) => group.map((item) => item.id))).toEqual([
      [1, 3],
      [2],
      [4],
    ]);
  });
});
