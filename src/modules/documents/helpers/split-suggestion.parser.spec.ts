import { parseSplitSuggestion } from './split-suggestion.parser';

describe('parseSplitSuggestion', () => {
  const types = new Set([3, 7]);

  it('convierte rangos en hojas y conserva tipos válidos', () => {
    const groups = parseSplitSuggestion(
      {
        groups: [
          {
            startPage: 1,
            endPage: 2,
            documentTypeId: 3,
            title: ' Orden médica ',
            confidence: 0.9,
          },
          { startPage: 3, endPage: 3, documentTypeId: 7, confidence: 2 },
        ],
      },
      3,
      types,
    );

    expect(groups).toEqual([
      {
        pages: [1, 2],
        clinicalDocumentTypeId: 3,
        title: 'Orden médica',
        confidence: 0.9,
      },
      { pages: [3], clinicalDocumentTypeId: 7, title: null, confidence: 1 },
    ]);
  });

  it('descarta tipos de otra institución y recorta rangos fuera del PDF', () => {
    const groups = parseSplitSuggestion(
      { groups: [{ startPage: 0, endPage: 9, documentTypeId: 99 }] },
      4,
      types,
    );

    expect(groups).toEqual([
      {
        pages: [1, 2, 3, 4],
        clinicalDocumentTypeId: null,
        title: null,
        confidence: null,
      },
    ]);
  });

  it('evita hojas repetidas cuando los rangos se superponen y ordena por hoja', () => {
    const groups = parseSplitSuggestion(
      {
        groups: [
          { startPage: 4, endPage: 5 },
          { startPage: 1, endPage: 3 },
          { startPage: 3, endPage: 4 },
        ],
      },
      5,
      types,
    );

    expect(groups.map((group) => group.pages)).toEqual([[1, 2, 3], [4], [5]]);
  });

  it('devuelve vacío ante respuestas inválidas', () => {
    expect(parseSplitSuggestion(null, 3, types)).toEqual([]);
    expect(parseSplitSuggestion({ groups: 'x' }, 3, types)).toEqual([]);
    expect(
      parseSplitSuggestion({ groups: [{ startPage: 'a' }] }, 3, types),
    ).toEqual([]);
  });
});
