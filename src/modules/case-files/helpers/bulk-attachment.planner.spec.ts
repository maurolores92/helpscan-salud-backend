import { planBulkAttachment } from './bulk-attachment.planner';

describe('planBulkAttachment', () => {
  const base = {
    caseFilePatientId: 10,
    attachedDocumentIds: [] as number[],
    allowMultiple: true,
  };

  it('adjunta los documentos del paciente en el orden recibido', () => {
    const plan = planBulkAttachment({
      ...base,
      documents: [
        { id: 3, patientId: 10 },
        { id: 1, patientId: 10 },
      ],
    });

    expect(plan).toEqual({
      toAttach: [3, 1],
      alreadyAttached: [],
      wrongPatient: [],
      exceedsSingle: false,
    });
  });

  it('marca los documentos sin paciente o de otro paciente', () => {
    const plan = planBulkAttachment({
      ...base,
      documents: [
        { id: 1, patientId: null },
        { id: 2, patientId: 99 },
        { id: 3, patientId: 10 },
      ],
    });

    expect(plan.wrongPatient).toEqual([1, 2]);
  });

  it('ignora los ya adjuntos aunque sean de otro paciente', () => {
    const plan = planBulkAttachment({
      ...base,
      attachedDocumentIds: [5],
      documents: [{ id: 5, patientId: 10 }],
    });

    expect(plan).toEqual({
      toAttach: [],
      alreadyAttached: [5],
      wrongPatient: [],
      exceedsSingle: false,
    });
  });

  it('detecta cuando un requisito de documento único quedaría con más de uno', () => {
    const single = { ...base, allowMultiple: false };

    expect(
      planBulkAttachment({
        ...single,
        documents: [
          { id: 1, patientId: 10 },
          { id: 2, patientId: 10 },
        ],
      }).exceedsSingle,
    ).toBe(true);
    expect(
      planBulkAttachment({
        ...single,
        attachedDocumentIds: [7],
        documents: [{ id: 1, patientId: 10 }],
      }).exceedsSingle,
    ).toBe(true);
    expect(
      planBulkAttachment({ ...single, documents: [{ id: 1, patientId: 10 }] })
        .exceedsSingle,
    ).toBe(false);
  });
});
