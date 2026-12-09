import { DocumentProcessingMode } from './document-extraction.types';

const DEFAULT_FULL_OCR_PAGE_LIMIT = 3;
const DEFAULT_BATCH_PAGE_THRESHOLD = 5;

const readNonNegativeInt = (
  raw: string | undefined,
  fallback: number,
): number => {
  const value = Number(raw);
  return Number.isInteger(value) && value >= 0 ? value : fallback;
};

export interface DocumentExtractionLimits {
  /** Documentos chicos: solo las primeras N hojas escaneadas se leen completas con OCR. */
  fullOcrPageLimit: number;
  /** Por encima de N hojas el PDF es un lote: solo se lee el encabezado de cada hoja. */
  batchPageThreshold: number;
}

/** Límites de OCR configurables por entorno (OCR_FULL_PAGE_LIMIT, DOCUMENT_BATCH_PAGE_THRESHOLD). */
export const getDocumentExtractionLimits = (): DocumentExtractionLimits => ({
  fullOcrPageLimit: Math.max(
    1,
    readNonNegativeInt(
      process.env.OCR_FULL_PAGE_LIMIT,
      DEFAULT_FULL_OCR_PAGE_LIMIT,
    ),
  ),
  batchPageThreshold: readNonNegativeInt(
    process.env.DOCUMENT_BATCH_PAGE_THRESHOLD,
    DEFAULT_BATCH_PAGE_THRESHOLD,
  ),
});

/** Límites para leer solo encabezados de todas las hojas (sugerir cómo separar un PDF). */
export const HEADER_ONLY_LIMITS: DocumentExtractionLimits = {
  fullOcrPageLimit: 1,
  batchPageThreshold: 0,
};

/** Mismo criterio que el microservicio OCR (ocr-service/app/extractors/hybrid_engine.py). */
export const resolveProcessingMode = (
  pageCount: number,
  limits: DocumentExtractionLimits,
): DocumentProcessingMode => {
  if (pageCount > limits.batchPageThreshold) return 'batch';
  if (pageCount > limits.fullOcrPageLimit) return 'limited';
  return 'full';
};
