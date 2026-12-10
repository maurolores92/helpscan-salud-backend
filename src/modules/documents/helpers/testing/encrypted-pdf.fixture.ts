import { PDFDocument } from 'pdf-lib';

/** PDF que declara cifrado en su trailer: pdf-lib lo rechaza igual que a uno protegido de verdad. */
export const buildEncryptedLookingPdf = async (): Promise<Buffer> => {
  const pdf = await PDFDocument.create();
  pdf.addPage([100, 200]);
  pdf.context.trailerInfo.Encrypt = pdf.context.obj({});

  return Buffer.from(await pdf.save());
};
