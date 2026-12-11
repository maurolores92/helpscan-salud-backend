import { BadRequestException } from '@nestjs/common';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { PDFDocument } from 'pdf-lib';
import { PdfSealService } from '../../pdf-seal/services/pdf-seal.service';
import { PlatformSealCertificateService } from '../../pdf-seal/services/platform-seal-certificate.service';
import { DocumentSigningService } from './document-signing.service';
import { verifyLastPadesSignature } from '../../pdf-seal/helpers/testing/pades-signature.verifier';

jest.mock('../../documents/helpers/document-file-reader.helper', () => ({
  readDocumentPdfBuffer: jest.fn(),
}));
import { readDocumentPdfBuffer } from '../../documents/helpers/document-file-reader.helper';

// PNG transparente de 1×1 px.
const SIGNATURE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const actor = { id: 7, companyId: 3 };
const box = { x: 0.55, y: 0.8, width: 0.35, height: 0.12 };
const onPages = (...pages: number[]) => ({
  placements: pages.map((page) => ({ page, ...box })),
});

const buildPdfBuffer = async (pages: number): Promise<Buffer> => {
  const pdf = await PDFDocument.create();
  for (let index = 0; index < pages; index++) pdf.addPage([595, 842]);
  return Buffer.from(await pdf.save());
};

const createService = async (
  overrides: {
    current?: object;
    children?: number;
    signature?: Buffer | null;
  } = {},
) => {
  (readDocumentPdfBuffer as jest.Mock).mockReturnValue(await buildPdfBuffer(2));
  const current = {
    id: 10,
    companyId: 3,
    originalName: 'lote.pdf',
    title: 'Lote',
    pageCount: 2,
    signedAt: null,
    signatureInfo: null,
    ...overrides.current,
  };
  const signedCopy = {
    id: 11,
    title: 'Lote',
    originalName: 'lote (firmado).pdf',
    pageCount: 2,
  };

  let storedBuffer: Buffer | null = null;
  const deps = {
    documentModel: {
      findOne: jest.fn().mockResolvedValue(current),
      count: jest.fn().mockResolvedValue(overrides.children ?? 0),
    },
    userModel: {
      findByPk: jest.fn().mockResolvedValue({ name: 'Ana', lastName: 'Pérez' }),
    },
    pdfLoader: { load: (buffer: Buffer) => PDFDocument.load(buffer) },
    pdfSeal: {
      seal: jest.fn(async (pdf: PDFDocument) => ({
        buffer: Buffer.from(await pdf.save()),
        sha256: 'abc',
        certificateSubject: 'HelpScan',
      })),
    },
    writer: {
      createSignedCopy: jest.fn(
        (_original: unknown, version: { buffer: Buffer }) => {
          storedBuffer = version.buffer;
          return Promise.resolve({
            document: signedCopy,
            replacedAttachments: 2,
          });
        },
      ),
      replaceSignedFile: jest.fn(
        (document: unknown, version: { buffer: Buffer }) => {
          storedBuffer = version.buffer;
          return Promise.resolve(document);
        },
      ),
      findCaseFileIds: jest.fn().mockResolvedValue([]),
    },
    userSignatures: {
      readSignaturePng: jest
        .fn()
        .mockResolvedValue(
          overrides.signature === undefined
            ? SIGNATURE_PNG
            : overrides.signature,
        ),
    },
    auditService: {
      log: jest.fn().mockResolvedValue(undefined),
      logMany: jest.fn().mockResolvedValue(undefined),
    },
  };
  const service = new DocumentSigningService(
    deps.documentModel as any,
    deps.userModel as any,
    deps.pdfLoader as any,
    deps.pdfSeal as any,
    deps.writer as any,
    deps.userSignatures as any,
    deps.auditService as any,
  );
  return { service, deps, getStoredBuffer: () => storedBuffer };
};

const pageContents = async (buffer: Buffer): Promise<string[]> => {
  const pdf = await PDFDocument.load(buffer);
  return pdf.getPages().map((page) => page.node.Contents()?.toString() ?? '');
};

describe('DocumentSigningService', () => {
  it('debe crear la copia firmada en la primera firma, con la firma de la hoja elegida', async () => {
    // Arrange
    const { service, deps } = await createService();

    // Act
    const result = await service.sign(10, onPages(2), actor);

    // Assert
    expect(deps.writer.createSignedCopy).toHaveBeenCalledWith(
      expect.objectContaining({ id: 10 }),
      expect.objectContaining({ signedByUserId: 7 }),
      2,
    );
    expect(result).toMatchObject({
      originalDocumentId: 10,
      replacedAttachments: 2,
      signedPages: [2],
    });
    expect(result.document.id).toBe(11);
    expect(result.document.signatureInfo?.pages).toEqual([
      expect.objectContaining({
        page: 2,
        signerName: 'Ana Pérez',
        signerUserId: 7,
      }),
    ]);
  });

  it('debe estampar la firma solo en las hojas elegidas', async () => {
    // Arrange
    const { service, getStoredBuffer } = await createService();

    // Act
    await service.sign(10, onPages(2), actor);

    // Assert
    const [first, second] = await pageContents(getStoredBuffer() as Buffer);
    expect(first).toBe('');
    expect(second).not.toBe('');
  });

  it('debe firmar varias hojas en una sola operación', async () => {
    // Arrange
    const { service, getStoredBuffer } = await createService();

    // Act
    const result = await service.sign(10, onPages(1, 2), actor);

    // Assert
    expect(result.signedPages).toEqual([1, 2]);
    expect(
      (await pageContents(getStoredBuffer() as Buffer)).every(Boolean),
    ).toBe(true);
  });

  it('debe sumar la firma nueva a las anteriores en el mismo documento', async () => {
    // Arrange: documento firmado antes de la firma por hoja (formato con `page`).
    const { service, deps } = await createService({
      current: {
        signedAt: new Date('2026-12-09T10:00:00Z'),
        signatureInfo: {
          signerName: 'Luis Gómez',
          signedAt: '2026-12-09T10:00:00.000Z',
          page: 1,
          sha256: 'old',
          certificateSubject: 'HelpScan',
        },
      },
    });

    // Act
    const result = await service.sign(10, onPages(2), actor);

    // Assert
    expect(deps.writer.createSignedCopy).not.toHaveBeenCalled();
    expect(deps.writer.replaceSignedFile).toHaveBeenCalled();
    expect(result.document.id).toBe(10);
    expect(
      result.document.signatureInfo?.pages?.map((item) => [
        item.page,
        item.signerName,
      ]),
    ).toEqual([
      [1, 'Luis Gómez'],
      [2, 'Ana Pérez'],
    ]);
    expect(result.document.signatureInfo?.signerName).toBe('Ana Pérez');
  });

  it('debe rechazar un lote que ya tiene hojas separadas', async () => {
    const { service } = await createService({ children: 1 });

    await expect(service.sign(10, onPages(1), actor)).rejects.toThrow(
      'firmá cada documento por separado',
    );
  });

  it('debe pedir cargar la firma si el usuario no tiene una', async () => {
    const { service } = await createService({ signature: null });

    await expect(service.sign(10, onPages(1), actor)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('debe rechazar una hoja inexistente o una firma fuera de la hoja', async () => {
    const { service } = await createService();

    await expect(service.sign(10, onPages(1, 3), actor)).rejects.toThrow(
      'no existe la hoja 3',
    );
    await expect(
      service.sign(10, { placements: [{ page: 1, ...box, x: 0.9 }] }, actor),
    ).rejects.toThrow('dentro de la hoja');
  });
});

describe('DocumentSigningService con el sello real', () => {
  const previousRoot = process.env.STORAGE_ROOT_PATH;
  let storageRoot: string;

  beforeAll(() => {
    storageRoot = mkdtempSync(join(tmpdir(), 'signing-spec-'));
    process.env.STORAGE_ROOT_PATH = storageRoot;
  });

  afterAll(() => {
    process.env.STORAGE_ROOT_PATH = previousRoot;
    rmSync(storageRoot, { recursive: true, force: true });
  });

  it('debe producir un PDF firmado cuya firma valida', async () => {
    // Arrange
    const { service, getStoredBuffer } = await createService();
    (service as any).pdfSeal = new PdfSealService(
      new PlatformSealCertificateService(),
    );

    // Act
    await service.sign(10, onPages(1, 2), actor);

    // Assert
    expect(verifyLastPadesSignature(getStoredBuffer() as Buffer)).toMatchObject(
      {
        digestMatches: true,
        signatureValid: true,
        signatureCount: 1,
      },
    );
  });

  it('debe volver a sellar un PDF ya firmado al sumar otra firma', async () => {
    // Arrange: primera firma en la hoja 1.
    const { service, getStoredBuffer } = await createService();
    (service as any).pdfSeal = new PdfSealService(
      new PlatformSealCertificateService(),
    );
    const first = await service.sign(10, onPages(1), actor);
    (readDocumentPdfBuffer as jest.Mock).mockReturnValue(getStoredBuffer());
    (service as any).documentModel.findOne.mockResolvedValue({
      id: 11,
      companyId: 3,
      originalName: 'lote (firmado).pdf',
      signedAt: first.document.signedAt,
      signatureInfo: first.document.signatureInfo,
    });

    // Act: segunda firma en la hoja 2 sobre el PDF ya sellado.
    const second = await service.sign(11, onPages(2), actor);

    // Assert
    const finalBuffer = getStoredBuffer() as Buffer;
    expect(verifyLastPadesSignature(finalBuffer)).toMatchObject({
      digestMatches: true,
      signatureValid: true,
      signatureCount: 1,
    });
    expect((await pageContents(finalBuffer)).every(Boolean)).toBe(true);
    expect(
      second.document.signatureInfo?.pages?.map((item) => item.page),
    ).toEqual([1, 2]);
  });
});
