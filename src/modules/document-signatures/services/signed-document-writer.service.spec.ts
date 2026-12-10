import { existsSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { resolveSafeStorageFilePath } from '../../../common/utils/storage-path.util';
import {
  readDecryptedVaultFile,
  writeEncryptedVaultFile,
} from '../../../common/utils/vault-crypto.util';
import { prepareTenantPdfStorageTarget } from '../../documents/helpers/document-storage.helper';
import { SignedDocumentWriterService } from './signed-document-writer.service';

const signatureInfo = {
  signerName: 'Ana Pérez',
  signedAt: '2026-12-10T12:00:00.000Z',
  pages: [
    {
      page: 1,
      signerName: 'Ana Pérez',
      signerUserId: 7,
      signedAt: '2026-12-10T12:00:00.000Z',
    },
  ],
  sha256: 'abc',
  certificateSubject: 'HelpScan',
};

const asUpload = (buffer: Buffer) =>
  ({
    originalname: 'lote.pdf',
    mimetype: 'application/pdf',
    buffer,
    size: buffer.length,
  }) as Express.Multer.File;

describe('SignedDocumentWriterService', () => {
  const previousRoot = process.env.STORAGE_ROOT_PATH;
  let storageRoot: string;

  beforeAll(() => {
    storageRoot = mkdtempSync(join(tmpdir(), 'signed-writer-spec-'));
    process.env.STORAGE_ROOT_PATH = storageRoot;
  });

  afterAll(() => {
    process.env.STORAGE_ROOT_PATH = previousRoot;
    rmSync(storageRoot, { recursive: true, force: true });
  });

  it('debe reemplazar el archivo de la copia firmada y borrar la versión anterior', async () => {
    // Arrange
    const previous = Buffer.from('%PDF-anterior');
    const target = prepareTenantPdfStorageTarget(3, asUpload(previous));
    writeEncryptedVaultFile(target.fullPhysicalPath, previous, 3);
    const document: any = {
      id: 11,
      companyId: 3,
      originalName: 'lote (firmado).pdf',
      fileName: target.physicalFileName,
      filePath: target.relativePath,
    };
    document.update = jest.fn((changes: object) =>
      Promise.resolve(Object.assign(document, changes)),
    );
    const service = new SignedDocumentWriterService(
      {} as never,
      {} as never,
      {} as never,
    );

    // Act
    await service.replaceSignedFile(document, {
      buffer: Buffer.from('%PDF-nuevo'),
      signatureInfo,
      signedByUserId: 7,
    });

    // Assert
    const newPath = resolveSafeStorageFilePath(
      document.filePath,
      3,
      document.fileName,
    );
    expect(readDecryptedVaultFile(newPath, 3).toString()).toBe('%PDF-nuevo');
    expect(existsSync(target.fullPhysicalPath)).toBe(false);
    expect(document.update).toHaveBeenCalledWith(
      expect.objectContaining({
        signedByUserId: 7,
        signatureInfo,
        fileSize: 10,
      }),
    );
  });

  it('debe crear la copia firmada y ponerla en lugar del original en los expedientes', async () => {
    // Arrange
    const signed: any = { id: 11, update: jest.fn() };
    const store = jest
      .fn()
      .mockResolvedValue({ document: signed, reused: false });
    const attachmentUpdate = jest.fn().mockResolvedValue([2]);
    const sequelize = {
      transaction: (work: (t: object) => Promise<unknown>) => work({}),
    };
    const service = new SignedDocumentWriterService(
      { update: attachmentUpdate } as never,
      sequelize as never,
      { store } as never,
    );
    const original: any = {
      id: 10,
      companyId: 3,
      originalName: 'lote.pdf',
      title: 'Lote',
    };

    // Act
    const result = await service.createSignedCopy(
      original,
      { buffer: Buffer.from('%PDF'), signatureInfo, signedByUserId: 7 },
      3,
    );

    // Assert
    expect(store).toHaveBeenCalledWith(
      expect.objectContaining({
        originalName: 'lote (firmado).pdf',
        pages: [1, 2, 3],
      }),
    );
    expect(attachmentUpdate).toHaveBeenCalledWith(
      { documentId: 11 },
      expect.objectContaining({ where: { documentId: 10 } }),
    );
    expect(result.replacedAttachments).toBe(2);
  });
});
