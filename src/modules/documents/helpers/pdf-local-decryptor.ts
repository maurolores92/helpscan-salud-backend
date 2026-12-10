import {
  PDFDocument as DecryptingPdfDocument,
  PDFArray,
  PDFContext,
  PDFDict,
  PDFObject,
  PDFRef,
  PDFStream,
} from '@cantoo/pdf-lib';

/** El PDF pide contraseña para abrirse: no se puede desbloquear sin ella. */
export class PdfPasswordRequiredError extends Error {
  constructor() {
    super('El PDF pide contraseña para abrirse');
  }
}

const NEEDS_PASSWORD_MESSAGE = /needs password/i;

/**
 * Borra los objetos que ya nadie usa. Al descifrar quedan sueltos el diccionario de cifrado y las
 * tablas de referencias originales (xref streams); si se guardaran, pdf-lib vería el PDF todavía
 * como cifrado al volver a abrirlo.
 */
const dropUnreachableObjects = (context: PDFContext): void => {
  const reachable = new Set<string>();
  const pending: PDFObject[] = [
    context.trailerInfo.Root,
    context.trailerInfo.Info,
  ].filter((item): item is PDFObject => Boolean(item));

  while (pending.length) {
    const item = pending.pop() as PDFObject;
    if (item instanceof PDFRef) {
      if (reachable.has(item.tag)) continue;
      reachable.add(item.tag);
      const target = context.lookup(item);
      if (target) pending.push(target);
    } else if (item instanceof PDFDict) {
      pending.push(...item.values());
    } else if (item instanceof PDFArray) {
      pending.push(...item.asArray());
    } else if (item instanceof PDFStream) {
      pending.push(item.dict);
    }
  }

  for (const [ref] of context.enumerateIndirectObjects()) {
    if (!reachable.has(ref.tag)) context.delete(ref);
  }
};

/**
 * Quita la protección de un PDF que se abre sin contraseña (solo restringe permisos, como muchos
 * documentos firmados o emitidos por sistemas). Lo hace dentro del backend con `@cantoo/pdf-lib`,
 * un fork de pdf-lib que sí descifra (RC4 y AES), sin depender de otro servicio.
 */
export const decryptPdfLocally = async (buffer: Buffer): Promise<Buffer> => {
  let pdf: DecryptingPdfDocument;
  try {
    pdf = await DecryptingPdfDocument.load(buffer, { password: '' });
  } catch (error) {
    if (error instanceof Error && NEEDS_PASSWORD_MESSAGE.test(error.message)) {
      throw new PdfPasswordRequiredError();
    }
    throw error;
  }

  dropUnreachableObjects(pdf.context);
  return Buffer.from(await pdf.save({ useObjectStreams: false }));
};
