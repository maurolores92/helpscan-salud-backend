const BYTES_PER_MEGABYTE = 1024 * 1024;

/** Tamaño máximo por PDF subido desde el portal, si no se define DOCUMENT_UPLOAD_MAX_MB. */
const DEFAULT_DOCUMENT_UPLOAD_MAX_MB = 500;

const readPositiveNumber = (
  raw: string | undefined,
  fallback: number,
): number => {
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

/**
 * Tamaño máximo (bytes) de cada PDF subido desde el portal.
 * Los lotes escaneados pueden tener cientos de hojas, por eso el valor es alto y configurable.
 * Multer guarda el archivo en memoria: no conviene subirlo por encima de la RAM disponible.
 */
export const getDocumentUploadMaxBytes = (): number =>
  readPositiveNumber(
    process.env.DOCUMENT_UPLOAD_MAX_MB,
    DEFAULT_DOCUMENT_UPLOAD_MAX_MB,
  ) * BYTES_PER_MEGABYTE;
