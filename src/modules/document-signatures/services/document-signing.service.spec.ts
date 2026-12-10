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
const placement = { page: 2, x: 0.55, y: 0.8, width: 0.35, height: 0.12 };

const buildPdfBuffer = async (pages: number): Promise<Buffer> => {
  const pdf = await PDFDocument.create();
  for (let index = 0; index < pages; index++) pdf.addPage([595, 842]);
  return Buffer.from(await pdf.save());
};

const createService = async (
  overrides: {
    original?: object;
    children?: number;
    signature?: Buffer | null;
  } = {},
) => {
  (readDocumentPdfBuffer as jest.Mock).mockReturnValue(await buildPdfBuffer(2));
  const original = {
    id: 10,
    companyId: 3,
    originalName: 'lote.pdf',
    title: 'Lote',
    signedAt: null,
    discardedPages: null,
    ...overrides.original,
  };
  const signedDocument: any = {
    id: 11,
    title: 'Lote',
    originalName: 'lote (firmado).pdf',
    pageCount: 2,
  };
  signedDocument.update = jest.fn().mockResolvedValue(signedDocument);

  let storedBuffer: Buffer | null = null;
  const deps = {
    documentModel: {
      findOne: jest.fn().mockResolvedValue(original),
      count: jest.fn().mockResolvedValue(overrides.children ?? 0),
    },
    attachmentModel: { update: jest.fn().mockResolvedValue([2]) },
    userModel: {
      findByPk: jest.fn().mockResolvedValue({ name: 'Ana', lastName: 'Pérez' }),
    },
    sequelize: {
      transaction: (work: (t: object) => Promise<unknown>) => work({}),
    },
    pdfLoader: { load: (buffer: Buffer) => PDFDocument.load(buffer) },
    pdfSeal: {
      seal: jest.fn(async (pdf: PDFDocument) => {
        storedBuffer = Buffer.from(await pdf.save());
        return {
          buffer: storedBuffer,
          sha256: 'abc',
          certificateSubject: 'HelpScan',
        };
      }),
    },
    derivedStorage: {
      store: jest
        .fn()
        .mockResolvedValue({ document: signedDocument, reused: false }),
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
    auditService: { log: jest.fn().mockResolvedValue(undefined) },
  };
  const service = new DocumentSigningService(
    deps.documentModel as any,
    deps.attachmentModel as any,
    deps.userModel as any,
    deps.sequelize as any,
    deps.pdfLoader as any,
    deps.pdfSeal as any,
    deps.derivedStorage as any,
    deps.userSignatures as any,
    deps.auditService as any,
  );
  return { service, deps, signedDocument, getStoredBuffer: () => storedBuffer };
};

describe('DocumentSigningService', () => {
  it('debe guardar el PDF firmado como documento nuevo con todas las hojas', async () => {
    const { service, deps } = await createService();

    const result = await service.sign(10, placement, actor);

    expect(deps.derivedStorage.store).toHaveBeenCalledWith(
      expect.objectContaining({
        pages: [1, 2],
        originalName: 'lote (firmado).pdf',
        actorUserId: 7,
      }),
    );
    expect(result).toMatchObject({
      originalDocumentId: 10,
      replacedAttachments: 2,
    });
    expect(result.document.signatureInfo).toMatchObject({
      signerName: 'Ana Pérez',
      page: 2,
      sha256: 'abc',
    });
  });

  it('debe reemplazar el original por el firmado en los expedientes y marcarlo como firmado', async () => {
    const { service, deps, signedDocument } = await createService();

    await service.sign(10, placement, actor);

    expect(deps.attachmentModel.update).toHaveBeenCalledWith(
      { documentId: 11 },
      expect.objectContaining({ where: { documentId: 10 } }),
    );
    expect(signedDocument.update).toHaveBeenCalledWith(
      expect.objectContaining({
        signedByUserId: 7,
        signedAt: expect.any(Date),
      }),
      expect.anything(),
    );
  });

  it('debe estampar la firma en la hoja elegida', async () => {
    const { service, getStoredBuffer } = await createService();

    await service.sign(10, placement, actor);

    const stamped = await PDFDocument.load(getStoredBuffer() as Buffer);
    const pageContent = (page: number) =>
      stamped.getPage(page).node.Contents()?.toString() ?? '';
    expect(pageContent(1)).not.toBe('');
    expect(pageContent(0)).toBe('');
  });

  it('debe rechazar un documento ya firmado', async () => {
    const { service } = await createService({
      original: { signedAt: new Date() },
    });

    const act = service.sign(10, placement, actor);

    await expect(act).rejects.toThrow('ya está firmado');
  });

  it('debe rechazar un lote que ya tiene hojas separadas', async () => {
    const { service } = await createService({ children: 1 });

    const act = service.sign(10, placement, actor);

    await expect(act).rejects.toThrow('firmá cada documento por separado');
  });

  it('debe pedir cargar la firma si el usuario no tiene una', async () => {
    const { service } = await createService({ signature: null });

    const act = service.sign(10, placement, actor);

    await expect(act).rejects.toThrow(BadRequestException);
  });

  it('debe rechazar una hoja inexistente o una firma fuera de la hoja', async () => {
    const { service } = await createService();

    await expect(
      service.sign(10, { ...placement, page: 3 }, actor),
    ).rejects.toThrow('no existe la hoja 3');
    await expect(
      service.sign(10, { ...placement, x: 0.9 }, actor),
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
    const { service, deps } = await createService();
    (service as any).pdfSeal = new PdfSealService(
      new PlatformSealCertificateService(),
    );

    await service.sign(10, placement, actor);

    const storedBuffer = deps.derivedStorage.store.mock.calls[0][0]
      .buffer as Buffer;
    expect(verifyLastPadesSignature(storedBuffer)).toMatchObject({
      digestMatches: true,
      signatureValid: true,
    });
  });
});
