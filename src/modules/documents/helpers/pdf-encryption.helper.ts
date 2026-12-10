/**
 * pdf-lib no descifra PDFs: si se fuerza la carga de uno protegido (`ignoreEncryption`), copia el
 * contenido todavía cifrado y las hojas generadas salen en blanco. Por eso la carga es estricta y,
 * si el PDF está protegido, primero se desbloquea (ver `PdfEditingLoaderService`).
 */

/** Mensaje de pdf-lib al cargar un PDF cifrado sin `ignoreEncryption`. */
const ENCRYPTED_PDF_MESSAGE = /is encrypted/i;

/** Indica si el error de `PDFDocument.load` se debe a que el PDF está protegido (cifrado). */
export const isEncryptedPdfError = (error: unknown): boolean =>
  error instanceof Error && ENCRYPTED_PDF_MESSAGE.test(error.message);
