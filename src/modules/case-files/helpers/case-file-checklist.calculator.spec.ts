import { calculateChecklistProgress } from './case-file-checklist.calculator';

describe('calculateChecklistProgress', () => {
  const requirements = [
    { id: 10, position: 2, isRequired: true },
    { id: 11, position: 1, isRequired: true },
    { id: 12, position: 3, isRequired: false },
  ];

  it('debe informar los obligatorios faltantes en orden de entrega', () => {
    const attachments = [{ requirementId: 12 }];

    const progress = calculateChecklistProgress(requirements, attachments);

    expect(progress).toEqual(
      expect.objectContaining({
        requiredTotal: 2,
        requiredFulfilled: 0,
        optionalFulfilled: 1,
        percent: 0,
        isComplete: false,
        missingRequirementIds: [11, 10],
      }),
    );
  });

  it('debe marcar completo cuando todos los obligatorios tienen documento aunque falten opcionales', () => {
    const attachments = [
      { requirementId: 10 },
      { requirementId: 11 },
      { requirementId: 11 },
    ];

    const progress = calculateChecklistProgress(requirements, attachments);

    expect(progress.isComplete).toBe(true);
    expect(progress.percent).toBe(100);
    expect(progress.optionalFulfilled).toBe(0);
  });

  it('debe calcular el porcentaje parcial redondeado', () => {
    const threeRequired = [
      ...requirements.slice(0, 2),
      { id: 13, position: 4, isRequired: true },
    ];

    const progress = calculateChecklistProgress(threeRequired, [
      { requirementId: 10 },
    ]);

    expect(progress.percent).toBe(33);
  });

  it('debe considerar completo un tipo de prestación sin requisitos obligatorios', () => {
    const progress = calculateChecklistProgress(
      [{ id: 1, position: 1, isRequired: false }],
      [],
    );

    expect(progress.isComplete).toBe(true);
  });
});
