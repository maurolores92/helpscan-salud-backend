import { BadRequestException, NotFoundException } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import { Test, TestingModule } from '@nestjs/testing';
import { PDFDocument } from 'pdf-lib';
import { AuditService } from '../../audit/audit.service';
import { ClinicalDocumentType } from '../../benefit-types/models/clinical-document-type.model';
import { Document } from '../document.model';
import * as fileReader from '../helpers/document-file-reader.helper';
import { DocumentDerivedStorageService } from './document-derived-storage.service';
import { DocumentSplitService } from './document-split.service';
import { PdfEditingLoaderService } from './pdf-editing-loader.service';
import { SignedSplitSealerService } from './signed-split-sealer.service';

const tenantUser = { id: 7, companyId: 3 };

const buildPdf = async (pageCount: number): Promise<Buffer> => {
  const pdf = await PDFDocument.create();
  for (let index = 0; index < pageCount; index++) pdf.addPage([100, 200]);

  return Buffer.from(await pdf.save());
};

describe('DocumentSplitService', () => {
  let service: DocumentSplitService;
  let documentModel: { findOne: jest.Mock };
  let documentTypeModel: { findAll: jest.Mock };
  let derivedStorage: { store: jest.Mock };
  let auditService: { log: jest.Mock };

  beforeEach(async () => {
    jest
      .spyOn(fileReader, 'readDocumentPdfBuffer')
      .mockReturnValue(await buildPdf(6));
    documentModel = {
      findOne: jest.fn().mockResolvedValue({
        id: 50,
        companyId: 3,
        originalName: 'lote-scanner.pdf',
      }),
    };
    documentTypeModel = {
      findAll: jest.fn().mockResolvedValue([
        { id: 1, name: 'Autorización de la obra social' },
        { id: 2, name: 'Evoluciones médicas' },
      ]),
    };
    let nextId = 100;
    derivedStorage = {
      store: jest.fn().mockImplementation((params: any) =>
        Promise.resolve({
          reused: false,
          document: {
            id: nextId++,
            title: params.title,
            originalName: params.originalName,
            pageCount: params.pages.length,
            clinicalDocumentTypeId: params.clinicalDocumentTypeId,
          },
        }),
      ),
    };
    auditService = { log: jest.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DocumentSplitService,
        { provide: getModelToken(Document), useValue: documentModel },
        {
          provide: getModelToken(ClinicalDocumentType),
          useValue: documentTypeModel,
        },
        { provide: DocumentDerivedStorageService, useValue: derivedStorage },
        { provide: AuditService, useValue: auditService },
        {
          provide: PdfEditingLoaderService,
          useValue: { load: (buffer: Buffer) => PDFDocument.load(buffer) },
        },
        {
          provide: SignedSplitSealerService,
          useValue: {
            sealSegment: async (_parent: unknown, buffer: Buffer) => ({ buffer, sha256: null, certificateSubject: null }),
            inheritSignature: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get(DocumentSplitService);
  });

  afterEach(() => jest.restoreAllMocks());

  it('debe crear un documento por grupo con el tipo y las hojas elegidas', async () => {
    const dto = {
      segments: [
        { pages: [1], clinicalDocumentTypeId: 1 },
        { pages: [3, 4, 4, 6], clinicalDocumentTypeId: 2 },
        { pages: [2], title: 'Hoja suelta' },
      ],
    };

    const result = await service.split(50, dto, tenantUser);

    expect(result.documents).toHaveLength(3);
    expect(derivedStorage.store).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        pages: [3, 4, 6],
        title: 'Evoluciones médicas',
        documentTypeLabel: 'Evoluciones médicas',
        originalName: 'lote-scanner - Evoluciones médicas (p. 3-4, 6).pdf',
      }),
    );
    expect(derivedStorage.store).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        title: 'Hoja suelta',
        clinicalDocumentTypeId: null,
      }),
    );
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityId: 50,
        companyId: 3,
        payload: expect.objectContaining({
          createdDocumentIds: [100, 101, 102],
        }),
      }),
    );
  });

  it('debe rechazar hojas que no existen en el PDF', async () => {
    const attempt = service.split(
      50,
      { segments: [{ pages: [2, 7] }] },
      tenantUser,
    );

    await expect(attempt).rejects.toBeInstanceOf(BadRequestException);
    expect(derivedStorage.store).not.toHaveBeenCalled();
  });

  it('debe rechazar tipos de documento de otra institución', async () => {
    documentTypeModel.findAll.mockResolvedValue([]);

    const attempt = service.split(
      50,
      { segments: [{ pages: [1], clinicalDocumentTypeId: 99 }] },
      tenantUser,
    );

    await expect(attempt).rejects.toBeInstanceOf(NotFoundException);
  });

  it('debe rechazar un documento que no pertenece a la institución', async () => {
    documentModel.findOne.mockResolvedValue(null);

    const attempt = service.split(
      50,
      { segments: [{ pages: [1] }] },
      tenantUser,
    );

    await expect(attempt).rejects.toBeInstanceOf(NotFoundException);
  });
});
