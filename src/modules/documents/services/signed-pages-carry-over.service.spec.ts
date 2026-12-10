import { PDFDocument } from 'pdf-lib';
import type { Document, DocumentSignatureInfo } from '../document.model';
import { SignedPagesCarryOverService } from './signed-pages-carry-over.service';

const signedInfo: DocumentSignatureInfo = {
  signerName: 'Ana Pérez',
  signedAt: '2026-12-10T12:00:00.000Z',
  pages: [
    {
      page: 2,
      signerName: 'Ana Pérez',
      signerUserId: 7,
      signedAt: '2026-12-10T12:00:00.000Z',
    },
  ],
  sha256: 'abc',
  certificateSubject: 'HelpScan',
};

const buildPdf = async (): Promise<Buffer> => {
  const pdf = await PDFDocument.create();
  pdf.addPage([100, 100]);
  return Buffer.from(await pdf.save());
};

describe('SignedPagesCarryOverService', () => {
  const seal = jest.fn();
  const service = new SignedPagesCarryOverService({ seal } as never);

  beforeEach(() => {
    seal.mockReset();
    seal.mockResolvedValue({
      buffer: Buffer.from('sealed'),
      sha256: 'new-hash',
      certificateSubject: 'HelpScan',
    });
  });

  it('debe dejar el PDF sin sellar si no copia hojas firmadas', async () => {
    // Arrange
    const buffer = await buildPdf();

    // Act
    const result = await service.sealIfSigned(buffer, [
      { document: { id: 1, signatureInfo: signedInfo }, pages: [1] },
    ]);

    // Assert
    expect(result.seal).toBeNull();
    expect(result.buffer).toBe(buffer);
    expect(seal).not.toHaveBeenCalled();
  });

  it('debe volver a sellar y registrar las firmas de las hojas copiadas', async () => {
    // Arrange
    const update = jest.fn();
    const child = { update } as unknown as Document;

    // Act
    const result = await service.sealIfSigned(await buildPdf(), [
      { document: { id: 1, signatureInfo: signedInfo }, pages: [2] },
    ]);
    await service.apply(child, result);

    // Assert
    expect(result.buffer.toString()).toBe('sealed');
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        signedByUserId: 7,
        signatureInfo: expect.objectContaining({
          sha256: 'new-hash',
          pages: [
            expect.objectContaining({ page: 1, inheritedFromDocumentId: 1 }),
          ],
        }),
      }),
    );
  });
});
