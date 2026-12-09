import { DocumentPatientMatcherService } from './document-patient-matcher.service';

const detectedPatient = {
  lastName: 'Pérez',
  firstName: 'Juan',
  documentType: 'DNI',
  documentNumber: '30123456',
  birthDate: null,
  affiliateNumber: null,
  healthInsurer: 'IOMA',
  clinicalRecordNumber: null,
};

const buildDoc = (overrides: Record<string, unknown> = {}) => {
  const doc: any = {
    id: 7,
    companyId: 3,
    userId: 11,
    patientId: null,
    suggestedPatientId: null,
    detectedPatient,
    ...overrides,
  };
  doc.update = jest.fn((changes: object) =>
    Promise.resolve(Object.assign(doc, changes)),
  );
  return doc;
};

describe('DocumentPatientMatcherService', () => {
  const patientModel = { findAll: jest.fn() };
  const patientsService = { create: jest.fn() };
  const notificationsService = { dispatch: jest.fn() };
  const service = new DocumentPatientMatcherService(
    patientModel as any,
    patientsService as any,
    { registerPostProcessHook: jest.fn() } as any,
    notificationsService as any,
  );

  beforeEach(() => jest.clearAllMocks());

  it('sugiere el paciente que coincide por DNI sin crear uno nuevo', async () => {
    patientModel.findAll.mockResolvedValueOnce([
      { id: 50, documentNumber: '30123456' },
    ]);
    const doc = buildDoc();

    await service.suggestPatient(doc);

    expect(doc.update).toHaveBeenCalledWith({
      suggestedPatientId: 50,
      patientMatch: {
        method: 'document_number',
        createdPatient: false,
        documentNumberMismatch: false,
      },
    });
    expect(patientsService.create).not.toHaveBeenCalled();
  });

  it('crea el paciente si no existe y lo deja sugerido', async () => {
    patientModel.findAll.mockResolvedValue([]);
    patientsService.create.mockResolvedValue({ id: 99 });
    const doc = buildDoc();

    await service.suggestPatient(doc);

    expect(patientsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        lastName: 'Pérez',
        firstName: 'Juan',
        documentNumber: '30123456',
      }),
      { id: 11, companyId: 3 },
    );
    expect(doc.suggestedPatientId).toBe(99);
    expect(doc.patientMatch).toMatchObject({
      method: 'created',
      createdPatient: true,
    });
    expect(notificationsService.dispatch).toHaveBeenCalled();
  });

  it('si coincide el nombre pero no el DNI, sugiere y avisa la diferencia sin crear duplicados', async () => {
    patientModel.findAll.mockResolvedValueOnce([]).mockResolvedValueOnce([
      {
        id: 60,
        lastName: 'PEREZ',
        firstName: 'Juan',
        documentNumber: '30999999',
        birthDate: null,
      },
    ]);
    const doc = buildDoc();

    await service.suggestPatient(doc);

    expect(doc.patientMatch).toEqual({
      method: 'name',
      createdPatient: false,
      documentNumberMismatch: true,
    });
    expect(patientsService.create).not.toHaveBeenCalled();
  });

  it('no sugiere ni crea nada ante homónimos', async () => {
    const twin = { lastName: 'PEREZ', firstName: 'Juan', birthDate: null };
    patientModel.findAll.mockResolvedValueOnce([]).mockResolvedValueOnce([
      { id: 1, documentNumber: '1', ...twin },
      { id: 2, documentNumber: '2', ...twin },
    ]);
    const doc = buildDoc();

    await service.suggestPatient(doc);

    expect(doc.update).not.toHaveBeenCalled();
    expect(patientsService.create).not.toHaveBeenCalled();
  });

  it('no hace nada si el documento ya tiene paciente', async () => {
    await service.suggestPatient(buildDoc({ patientId: 5 }));
    expect(patientModel.findAll).not.toHaveBeenCalled();
  });
});
