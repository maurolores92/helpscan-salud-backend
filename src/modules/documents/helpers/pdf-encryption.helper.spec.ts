import { PDFDocument } from 'pdf-lib';
import { isEncryptedPdfError } from './pdf-encryption.helper';
import { buildEncryptedLookingPdf } from './testing/encrypted-pdf.fixture';

describe('isEncryptedPdfError', () => {
  it('debe reconocer el error de pdf-lib al abrir un PDF protegido', async () => {
    const encrypted = await buildEncryptedLookingPdf();

    const error = await PDFDocument.load(encrypted).catch(
      (err: unknown) => err,
    );

    expect(isEncryptedPdfError(error)).toBe(true);
  });

  it('no debe confundir otros errores de lectura con un PDF protegido', async () => {
    const error = await PDFDocument.load(Buffer.from('no es un pdf')).catch(
      (err: unknown) => err,
    );

    expect(isEncryptedPdfError(error)).toBe(false);
  });
});
