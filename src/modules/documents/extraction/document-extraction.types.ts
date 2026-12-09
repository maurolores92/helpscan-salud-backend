import { DetectedPatientData } from './detected-patient.parser';

export type ExtractionEngine =
  | 'native_text'
  | 'python_ocr'
  | 'gemini_text'
  | 'gemini_vision'
  | string;

/**
 * Cuánto se leyó con OCR:
 * - full: todas las hojas.
 * - limited: solo las primeras hojas (documentos chicos).
 * - batch: lote grande; de cada hoja escaneada solo el encabezado. No se clasifica con IA.
 */
export type DocumentProcessingMode = 'full' | 'limited' | 'batch';

/** Resultado normalizado de la extracción OCR / IA de un documento. */
export interface DocumentExtractionResult {
  documentType: string;
  title: string | null;
  summary: string | null;
  documentDate: string | null;
  tags: string[];
  /** Datos clave libres (clave-valor en snake_case) detectados en el documento. */
  extractedData: Record<string, any>;
  rawText: string;
  pageCount: number;
  aiConfidence: number | null;
  extractionEngine: ExtractionEngine;
  tokensUsed: number;
  processingMode: DocumentProcessingMode;
  /** Texto de cada hoja (índice 0 = hoja 1). Vacío si no se pudo separar por hoja. */
  pageTexts: string[];
  /** Paciente leído en el documento por la IA (null si no figura o no hubo IA). */
  detectedPatient: DetectedPatientData | null;
}

/** Texto plano obtenido de la capa nativa del PDF o del microservicio OCR. */
export interface PlainTextExtraction {
  rawText: string;
  pageCount: number;
  extractionEngine: ExtractionEngine;
  processingMode: DocumentProcessingMode;
  pageTexts: string[];
}

export const DEFAULT_DOCUMENT_TYPE = 'documento_general';
