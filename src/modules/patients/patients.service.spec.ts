import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/sequelize';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PatientsService } from './patients.service';
import { Patient, PatientDocumentType } from './patient.model';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditAction } from '../audit/audit.model';
import { normalizePatientInput } from './helpers/patient-data.normalizer';

const tenantUser = { id: 7, companyId: 3, role: { slug: 'company_admin' } };

const buildRecord = (data: Record<string, any>) => {
  const record: any = {
    ...data,
    get: (key?: string) => (key ? record[key] : { ...record }),
    update: jest.fn().mockImplementation(async (patch: Record<string, any>) => Object.assign(record, patch)),
    destroy: jest.fn().mockResolvedValue(undefined),
  };

  return record;
};

describe('PatientsService', () => {
  let service: PatientsService;
  let patientModel: any;
  let auditService: { log: jest.Mock };
  let notificationsService: { dispatch: jest.Mock };

  beforeEach(async () => {
    patientModel = {
      findAndCountAll: jest.fn().mockResolvedValue({ rows: [], count: 0 }),
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async (payload: Record<string, any>) => buildRecord({ id: 1, ...payload })),
    };
    auditService = { log: jest.fn().mockResolvedValue(undefined) };
    notificationsService = { dispatch: jest.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PatientsService,
        { provide: getModelToken(Patient), useValue: patientModel },
        { provide: AuditService, useValue: auditService },
        { provide: NotificationsService, useValue: notificationsService },
      ],
    }).compile();

    service = module.get(PatientsService);
  });

  it('crea el paciente en la compañía del usuario, normaliza el DNI y audita', async () => {
    const patient = await service.create(
      { lastName: 'Pérez', firstName: 'Ana', documentNumber: '30.123.456', affiliateNumber: ' 123 ' },
      tenantUser,
    );

    expect(patientModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: 3,
        documentNumber: '30123456',
        lastName: 'PÉREZ',
        affiliateNumber: '123',
        createdByUserId: 7,
      }),
    );
    expect(patient.id).toBe(1);
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: AuditAction.CREATE, entity: 'Patient', companyId: 3 }),
    );
  });

  it('rechaza un documento duplicado dentro de la misma institución', async () => {
    patientModel.findOne.mockResolvedValueOnce({ id: 99 });

    await expect(
      service.create({ lastName: 'Gómez', firstName: 'Luis', documentNumber: '20111222' }, tenantUser),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(patientModel.create).not.toHaveBeenCalled();
  });

  it('impide operar a un usuario sin compañía asignada', async () => {
    await expect(service.findAll({}, { id: 1, role: { slug: 'superadmin' } })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('filtra siempre por companyId al consultar el detalle y audita la lectura', async () => {
    patientModel.findOne.mockResolvedValueOnce(buildRecord({ id: 5, companyId: 3, lastName: 'RUIZ', firstName: 'Eva' }));

    await service.findById(5, tenantUser);

    expect(patientModel.findOne).toHaveBeenCalledWith({ where: { id: 5, companyId: 3 } });
    expect(auditService.log).toHaveBeenCalledWith(expect.objectContaining({ action: AuditAction.READ, entityId: 5 }));
  });

  it('devuelve 404 si el paciente pertenece a otra compañía', async () => {
    await expect(service.update(5, { phone: '123' }, tenantUser)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('actualiza registrando solo los campos modificados', async () => {
    const record = buildRecord({ id: 5, companyId: 3, lastName: 'RUIZ', firstName: 'Eva', phone: '111', documentNumber: '1' });
    patientModel.findOne.mockResolvedValueOnce(record).mockResolvedValue(null);

    await service.update(5, { phone: '222', firstName: 'Eva' }, tenantUser);

    expect(record.update).toHaveBeenCalledWith(expect.objectContaining({ phone: '222', updatedByUserId: 7 }));
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: AuditAction.UPDATE, payload: { patientId: 5, changedFields: ['phone'] } }),
    );
  });

  it('elimina con baja lógica, audita y notifica', async () => {
    const record = buildRecord({ id: 5, companyId: 3, lastName: 'RUIZ', firstName: 'Eva' });
    patientModel.findOne.mockResolvedValueOnce(record);

    await expect(service.remove(5, tenantUser)).resolves.toEqual({ success: true });

    expect(record.destroy).toHaveBeenCalled();
    expect(auditService.log).toHaveBeenCalledWith(expect.objectContaining({ action: AuditAction.DELETE, entityId: 5 }));
    expect(notificationsService.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'patient.deleted', companyId: 3 }),
    );
  });
});

describe('normalizePatientInput', () => {
  it('convierte textos vacíos en null y normaliza CUIL y grupo sanguíneo', () => {
    expect(
      normalizePatientInput({ email: '  ', cuil: '20123456783', bloodType: 'a+', notes: ' ok ' }),
    ).toEqual({ email: null, cuil: '20-12345678-3', bloodType: 'A+', notes: 'ok' });
  });

  it('conserva letras en pasaportes', () => {
    expect(
      normalizePatientInput({ documentType: PatientDocumentType.PASSPORT, documentNumber: 'aa 123' }).documentNumber,
    ).toBe('AA123');
  });
});
