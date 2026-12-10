import { PDFDocument as EncryptingPdfDocument } from '@cantoo/pdf-lib';
import { PDFDocument } from 'pdf-lib';

/** PDF que declara cifrado en su trailer: pdf-lib lo rechaza igual que a uno protegido de verdad. */
export const buildEncryptedLookingPdf = async (): Promise<Buffer> => {
  const pdf = await PDFDocument.create();
  pdf.addPage([100, 200]);
  pdf.context.trailerInfo.Encrypt = pdf.context.obj({});

  return Buffer.from(await pdf.save());
};

/**
 * PDF cifrado de verdad (AES-256) con `text` en cada hoja. Sin `userPassword` se abre sin
 * contraseña y solo restringe permisos, como los documentos protegidos que llegan a la plataforma.
 */
export const buildProtectedPdf = async (
  pageCount: number,
  options: { text?: string; userPassword?: string } = {},
): Promise<Buffer> => {
  const pdf = await EncryptingPdfDocument.create();
  for (let index = 0; index < pageCount; index++) {
    pdf
      .addPage([300, 300])
      .drawText(`${options.text ?? 'Hoja'} ${index + 1}`, { x: 20, y: 150 });
  }
  pdf.encrypt({
    userPassword: options.userPassword ?? '',
    ownerPassword: 'owner-secret',
    permissions: { printing: 'highResolution' },
  });

  return Buffer.from(await pdf.save());
};
