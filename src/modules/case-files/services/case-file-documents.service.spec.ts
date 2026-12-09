import { BadRequestException, ConflictException } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import { Test, TestingModule } from '@nestjs/testing';
import { AuditService } from '../../audit/audit.service';
import { BenefitTypeRequirement } from '../../benefit-types/models/benefit-type-requirement.model';
import { Document } from '../../documents/document.model';
import { NotificationsService } from '../../notifications/notifications.service';
import { CaseFileDocument } from '../models/case-file-document.model';
import { CaseFileStatus } from '../models/case-file.model';
import { CaseFileDocumentsService } from './case-file-documents.service';
import { CaseFileStatusService } from './case-file-status.service';
import { CaseFilesService } from './case-files.service';

const tenantUser = { id: 7, companyId: 3 };

const buildRecord = (data: Record<string, any>) => {
  const record: any = { ...data };
  record.update = jest
    .fn()
    .mockImplementation((patch: Record<string, any>) =>
      Promise.resolve(Object.assign(record, patch)),
    );
  record.destroy = jest.fn().mockResolvedValue(undefined);

  return record;
};

describe('CaseFileDocumentsService', () => {
  let service: CaseFileDocumentsService;
  let caseFile: any;
  let attachmentModel: any;
  let requirementModel: any;
  let documentModel: any;
  let notificationsService: { dispatch: jest.Mock };

  beforeEach(async () => {
    caseFile = buildRecord({
      id: 5,
      companyId: 3,
      patientId: 40,
      benefitTypeId: 2,
      status: CaseFileStatus.IN_PROGRESS,
      createdByUserId: 9,
    });
    const requirements = [
      { id: 100, position: 1, isRequired: true, allowMultiple: false },
      { id: 101, position: 2, isRequired: true, allowMultiple: true },
    ];
    const attachments: any[] = [];

    attachmentModel = {
      findAll: jest
        .fn()
        .mockImplementation(({ where }: any) =>
          Promise.resolve(
            attachments.filter(
              (item) =>
                item.caseFileId === where.caseFileId &&
                (!where.requirementId ||
                  item.requirementId === where.requirementId),
            ),
          ),
        ),
      findOne: jest.fn(),
      create: jest.fn().mockImplementation((payload: any) => {
        const record = buildRecord({ id: attachments.length + 1, ...payload });
        attachments.push(record);

        return Promise.resolve(record);
      }),
    };
    requirementModel = {
      findOne: jest
        .fn()
        .mockImplementation(({ where }: any) =>
          Promise.resolve(
            requirements.find((item) => item.id === where.id) ?? null,
          ),
        ),
      findAll: jest.fn().mockResolvedValue(requirements),
    };
    documentModel = {
      findOne: jest
        .fn()
        .mockResolvedValue(buildRecord({ id: 70, patientId: null })),
    };
    notificationsService = { dispatch: jest.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CaseFileDocumentsService,
        CaseFileStatusService,
        { provide: getModelToken(CaseFileDocument), useValue: attachmentModel },
        {
          provide: getModelToken(BenefitTypeRequirement),
          useValue: requirementModel,
        },
        { provide: getModelToken(Document), useValue: documentModel },
        {
          provide: CaseFilesService,
          useValue: { findOwned: jest.fn().mockResolvedValue(caseFile) },
        },
        {
          provide: AuditService,
          useValue: { log: jest.fn().mockResolvedValue(undefined) },
        },
        { provide: NotificationsService, useValue: notificationsService },
      ],
    }).compile();

    service = module.get(CaseFileDocumentsService);
  });

  it('debe adjuntar el documento, asignarle el paciente y mantener el expediente en curso', async () => {
    const document = buildRecord({ id: 70, patientId: null });
    documentModel.findOne.mockResolvedValue(document);

    const result = await service.attach(
      5,
      { requirementId: 100, documentId: 70 },
      tenantUser,
    );

    expect(document.update).toHaveBeenCalledWith({ patientId: 40 });
    expect(result.progress).toEqual(
      expect.objectContaining({ requiredFulfilled: 1, isComplete: false }),
    );
    expect(caseFile.update).not.toHaveBeenCalled();
    expect(notificationsService.dispatch).not.toHaveBeenCalled();
  });

  it('debe marcar el expediente completo y notificar al completar el último requisito obligatorio', async () => {
    await service.attach(5, { requirementId: 100, documentId: 70 }, tenantUser);
    documentModel.findOne.mockResolvedValue(
      buildRecord({ id: 71, patientId: 40 }),
    );

    const result = await service.attach(
      5,
      { requirementId: 101, documentId: 71 },
      tenantUser,
    );

    expect(result.progress.isComplete).toBe(true);
    expect(caseFile.update).toHaveBeenCalledWith(
      expect.objectContaining({ status: CaseFileStatus.COMPLETE }),
    );
    expect(notificationsService.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'case_file.completed',
        companyId: 3,
        targetUserId: 9,
      }),
    );
  });

  it('debe rechazar un segundo documento en un requisito que admite uno solo', async () => {
    await service.attach(5, { requirementId: 100, documentId: 70 }, tenantUser);
    documentModel.findOne.mockResolvedValue(
      buildRecord({ id: 71, patientId: null }),
    );

    const attempt = service.attach(
      5,
      { requirementId: 100, documentId: 71 },
      tenantUser,
    );

    await expect(attempt).rejects.toBeInstanceOf(ConflictException);
  });

  it('debe rechazar un documento asignado a otro paciente', async () => {
    documentModel.findOne.mockResolvedValue(
      buildRecord({ id: 70, patientId: 99 }),
    );

    const attempt = service.attach(
      5,
      { requirementId: 100, documentId: 70 },
      tenantUser,
    );

    await expect(attempt).rejects.toThrow(
      'El documento pertenece a otro paciente',
    );
  });

  it('debe rechazar un requisito ajeno al tipo de prestación del expediente', async () => {
    const attempt = service.attach(
      5,
      { requirementId: 999, documentId: 70 },
      tenantUser,
    );

    await expect(attempt).rejects.toBeInstanceOf(BadRequestException);
  });

  it('debe volver el expediente a en curso al quitar un documento obligatorio', async () => {
    caseFile.status = CaseFileStatus.COMPLETE;
    attachmentModel.findOne.mockResolvedValue(
      buildRecord({ id: 1, caseFileId: 5, requirementId: 100, documentId: 70 }),
    );

    const result = await service.detach(5, 1, tenantUser);

    expect(result.progress.isComplete).toBe(false);
    expect(caseFile.update).toHaveBeenCalledWith({
      status: CaseFileStatus.IN_PROGRESS,
      completedAt: null,
    });
  });
});
