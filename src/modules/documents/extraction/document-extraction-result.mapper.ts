import {
  DEFAULT_DOCUMENT_TYPE,
  DocumentExtractionResult,
  ExtractionEngine,
  PlainTextExtraction,
} from './document-extraction.types';

import { normalizeDetectedPatient } from './detected-patient.parser';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TAGS = 10;

const toTrimmedString = (value: unknown, maxLength: number): string | null => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text ? text.slice(0, maxLength) : null;
};

export const normalizeDocumentType = (value: unknown): string =>
  String(value || DEFAULT_DOCUMENT_TYPE)
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 80) || DEFAULT_DOCUMENT_TYPE;

const normalizeTags = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return value
    .map((tag) => String(tag).toLowerCase().trim())
    .filter(Boolean)
    .slice(0, MAX_TAGS);
};

const normalizeConfidence = (value: unknown): number | null => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(1, value));
};

/** Extrae un objeto JSON de la respuesta del modelo (tolera bloques markdown o texto extra). */
export const parseJsonObjectFromModelOutput = (raw: string): Record<string, any> | null => {
  if (!raw || typeof raw !== 'string') return null;

  let cleaned = raw.trim();
  const markdownMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (markdownMatch?.[1]) cleaned = markdownMatch[1].trim();

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }

  try {
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
};

/** Resultado mínimo cuando no hay IA disponible: solo texto, sin clasificación. */
export const buildPlainTextResult = (plain: PlainTextExtraction): DocumentExtractionResult => ({
  documentType: DEFAULT_DOCUMENT_TYPE,
  title: null,
  summary: null,
  documentDate: null,
  tags: [],
  extractedData: {},
  rawText: plain.rawText,
  pageCount: plain.pageCount,
  aiConfidence: null,
  extractionEngine: plain.extractionEngine,
  tokensUsed: 0,
  processingMode: plain.processingMode,
  pageTexts: plain.pageTexts,
  detectedPatient: null,
});

export const BATCH_DOCUMENT_TYPE = 'lote_escaneado';

/** Lote grande: no se clasifica con IA; queda listo para separar hojas. */
export const buildBatchResult = (plain: PlainTextExtraction): DocumentExtractionResult => ({
  ...buildPlainTextResult(plain),
  documentType: BATCH_DOCUMENT_TYPE,
  title: `Lote escaneado (${plain.pageCount} hojas)`,
  summary: 'Lote de varias hojas. Usá "Separar hojas" para dividirlo en documentos por tipo.',
});

/** Normaliza el JSON devuelto por la IA al contrato `DocumentExtractionResult`. */
export const mapModelOutputToResult = (params: {
  parsed: Record<string, any>;
  plain: PlainTextExtraction;
  engine: ExtractionEngine;
  tokensUsed: number;
}): DocumentExtractionResult => {
  const { parsed, plain, engine, tokensUsed } = params;
  const modelRawText = toTrimmedString(parsed.rawText, 500_000);
  const rawText =
    engine === 'gemini_vision' ? modelRawText || plain.rawText : plain.rawText || modelRawText || '';

  return {
    documentType: normalizeDocumentType(parsed.documentType),
    title: toTrimmedString(parsed.title, 255),
    summary: toTrimmedString(parsed.summary, 4000),
    documentDate:
      typeof parsed.documentDate === 'string' && ISO_DATE_PATTERN.test(parsed.documentDate)
        ? parsed.documentDate
        : null,
    tags: normalizeTags(parsed.tags),
    extractedData:
      parsed.attributes && typeof parsed.attributes === 'object' ? parsed.attributes : {},
    rawText,
    pageCount: plain.pageCount,
    aiConfidence: normalizeConfidence(parsed.aiConfidence),
    extractionEngine: engine,
    tokensUsed,
    processingMode: plain.processingMode,
    pageTexts: plain.pageTexts,
    detectedPatient: normalizeDetectedPatient(parsed.patient),
  };
};
