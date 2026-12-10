import { UnprocessableEntityException } from '@nestjs/common';
import { PDFDocument } from 'pdf-lib';
import {
  buildEncryptedLookingPdf,
  buildProtectedPdf,
} from '../helpers/testing/encrypted-pdf.fixture';
import { extractPdfPages } from '../helpers/pdf-page-tools.helper';
import { PdfEditingLoaderService } from './pdf-editing-loader.service';
import { PdfUnlockClient } from './pdf-unlock.client';

const buildPdf = async (pageCount: number): Promise<Buffer> => {
  const pdf = await PDFDocument.create();
  for (let index = 0; index < pageCount; index++) pdf.addPage([100, 200]);

  return Buffer.from(await pdf.save());
};

describe('PdfEditingLoaderService', () => {
  let unlockClient: { unlock: jest.Mock };
  let service: PdfEditingLoaderService;

  beforeEach(() => {
    unlockClient = { unlock: jest.fn() };
    service = new PdfEditingLoaderService(
      unlockClient as unknown as PdfUnlockClient,
    );
  });

  it('debe abrir un PDF sin protección sin pedir el desbloqueo', async () => {
    const plain = await buildPdf(3);

    const pdf = await service.load(plain, 'lote.pdf');

    expect(pdf.getPageCount()).toBe(3);
    expect(unlockClient.unlock).not.toHaveBeenCalled();
  });

  it('debe desbloquear en el backend un PDF protegido, sin usar el servicio de PDFs', async () => {
    // Arrange
    const protectedPdf = await buildProtectedPdf(3);

    // Act
    const pdf = await service.load(protectedPdf, 'protegido.pdf');

    // Assert
    expect(pdf.getPageCount()).toBe(3);
    expect(pdf.isEncrypted).toBe(false);
    expect(unlockClient.unlock).not.toHaveBeenCalled();
  });

  it('debe poder separar hojas de un PDF protegido sin que salgan en blanco', async () => {
    // Arrange
    const pdf = await service.load(await buildProtectedPdf(3), 'protegido.pdf');

    // Act
    const part = await PDFDocument.load(await extractPdfPages(pdf, [2]));

    // Assert: el contenido copiado es el texto descifrado, no bytes cifrados.
    const content = part.getPage(0).node.Contents()?.toString() ?? '';
    expect(part.getPageCount()).toBe(1);
    expect(content).not.toBe('');
  });

  it('debe avisar que el PDF pide contraseña para abrirse', async () => {
    const withPassword = await buildProtectedPdf(1, { userPassword: 'abrir' });

    const action = service.load(withPassword, 'con-clave.pdf');

    await expect(action).rejects.toThrow(UnprocessableEntityException);
    expect(unlockClient.unlock).not.toHaveBeenCalled();
  });

  it('debe usar el servicio de PDFs como respaldo si el backend no puede desbloquearlo', async () => {
    // Arrange: cifrado declarado pero inválido, que el descifrado local no entiende.
    const encrypted = await buildEncryptedLookingPdf();
    unlockClient.unlock.mockResolvedValue(await buildPdf(2));

    // Act
    const pdf = await service.load(encrypted, 'firmado.pdf');

    // Assert
    expect(unlockClient.unlock).toHaveBeenCalledWith(encrypted, 'firmado.pdf');
    expect(pdf.getPageCount()).toBe(2);
  });

  it('debe devolver el mismo buffer al preparar un PDF sin protección', async () => {
    const plain = await buildPdf(1);

    const prepared = await service.prepare(plain, 'lote.pdf');

    expect(prepared).toBe(plain);
  });

  it('debe propagar los errores que no son de protección', async () => {
    const broken = Buffer.from('no es un pdf');

    const action = service.load(broken, 'roto.pdf');

    await expect(action).rejects.toThrow();
    expect(unlockClient.unlock).not.toHaveBeenCalled();
  });
});
