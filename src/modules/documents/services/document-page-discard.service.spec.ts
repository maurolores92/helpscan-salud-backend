import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import { Test, TestingModule } from '@nestjs/testing';
import { Sequelize } from 'sequelize-typescript';
import { AuditService } from '../../audit/audit.service';
import { Document } from '../document.model';
import { DocumentPageDiscardService } from './document-page-discard.service';

const tenantUser = { id: 7, companyId: 3 };

describe('DocumentPageDiscardService', () => {
  let service: DocumentPageDiscardService;
  let document: {
    id: number;
    originalName: string;
    pageCount: number;
    discardedPages: number[] | null;
    update: jest.Mock;
  };
  let documentModel: { findOne: jest.Mock };
  let sequelize: { query: jest.Mock };
  let auditService: { log: jest.Mock };

  beforeEach(async () => {
    document = {
      id: 50,
      originalName: 'lote-scanner.pdf',
      pageCount: 10,
      discardedPages: [2],
      update: jest.fn().mockResolvedValue(undefined),
    };
    documentModel = { findOne: jest.fn().mockResolvedValue(document) };
    sequelize = {
      query: jest.fn().mockResolvedValue([{ page: 4, caseFileId: 11 }]),
    };
    auditService = { log: jest.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DocumentPageDiscardService,
        { provide: getModelToken(Document), useValue: documentModel },
        { provide: Sequelize, useValue: sequelize },
        { provide: AuditService, useValue: auditService },
      ],
    }).compile();
    service = module.get(DocumentPageDiscardService);
  });

  it('debe devolver las hojas descartadas y las hojas en uso del lote', async () => {
    const status = await service.getPageStatus(50, tenantUser);

    expect(status).toEqual({
      pageCount: 10,
      discardedPages: [2],
      usedPages: [{ page: 4, caseFileId: 11 }],
    });
    expect(documentModel.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 50, companyId: 3 } }),
    );
  });

  it('debe descartar y restaurar hojas, y registrar la auditoría', async () => {
    const dto = { pages: [7, 6, 7] };

    const status = await service.updateDiscardedPages(50, dto, tenantUser);

    expect(status.discardedPages).toEqual([6, 7]);
    expect(document.update).toHaveBeenCalledWith({ discardedPages: [6, 7] });
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: 'Document',
        entityId: 50,
        companyId: 3,
        payload: expect.objectContaining({ discarded: [6, 7], restored: [2] }),
      }),
    );
  });

  it('debe guardar null cuando se restauran todas las hojas', async () => {
    const dto = { pages: [] };

    await service.updateDiscardedPages(50, dto, tenantUser);

    expect(document.update).toHaveBeenCalledWith({ discardedPages: null });
  });

  it('debe rechazar el descarte de una hoja asociada a un expediente', async () => {
    const dto = { pages: [2, 4] };

    const action = service.updateDiscardedPages(50, dto, tenantUser);

    await expect(action).rejects.toBeInstanceOf(ConflictException);
    expect(document.update).not.toHaveBeenCalled();
  });

  it('debe rechazar una hoja que no existe en el PDF', async () => {
    const dto = { pages: [11] };

    const action = service.updateDiscardedPages(50, dto, tenantUser);

    await expect(action).rejects.toBeInstanceOf(BadRequestException);
  });

  it('no debe modificar nada si la lista no cambió', async () => {
    const dto = { pages: [2] };

    await service.updateDiscardedPages(50, dto, tenantUser);

    expect(document.update).not.toHaveBeenCalled();
    expect(auditService.log).not.toHaveBeenCalled();
  });

  it('debe fallar si el documento no es de la institución', async () => {
    documentModel.findOne.mockResolvedValue(null);

    const action = service.getPageStatus(99, tenantUser);

    await expect(action).rejects.toBeInstanceOf(NotFoundException);
  });
});
