import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DocumentExtractionLimits } from '../extraction/document-extraction.limits';
import {
  DocumentProcessingMode,
  PlainTextExtraction,
} from '../extraction/document-extraction.types';

/** Lotes escaneados grandes se procesan hoja por hoja a 300 DPI: pueden tardar varios minutos. */
const DEFAULT_OCR_REQUEST_TIMEOUT_MS = 30 * 60_000;

const getOcrRequestTimeoutMs = (): number => {
  const value = Number(process.env.OCR_REQUEST_TIMEOUT_MS);
  return Number.isFinite(value) && value > 0
    ? value
    : DEFAULT_OCR_REQUEST_TIMEOUT_MS;
};
const OCR_HEALTH_TIMEOUT_MS = 5_000;

interface OcrHealthBody {
  tesseract?: { available: boolean; reason?: string; version?: string };
}

const getOcrBaseUrl = (): string | null =>
  process.env.OCR_SERVICE_URL?.trim().replace(/\/+$/, '') || null;

const PROCESSING_MODES: DocumentProcessingMode[] = ['full', 'limited', 'batch'];

const parseProcessingMode = (value: unknown): DocumentProcessingMode =>
  PROCESSING_MODES.includes(value as DocumentProcessingMode)
    ? (value as DocumentProcessingMode)
    : 'full';

const parsePageTexts = (value: unknown): string[] =>
  Array.isArray(value) ? value.map((text) => String(text ?? '')) : [];

/** Candidatos de URL: en desarrollo local el host `ocr:8000` de Docker se reemplaza por localhost. */
const resolveCandidateUrls = (baseUrl: string): string[] =>
  baseUrl.includes('ocr:8000') ? [baseUrl, 'http://localhost:8000'] : [baseUrl];

/**
 * Cliente del microservicio OCR en Python (PyMuPDF + Tesseract).
 * Devuelve solo texto plano; la clasificación la hace la IA.
 */
@Injectable()
export class OcrServiceClient implements OnModuleInit {
  private readonly logger = new Logger(OcrServiceClient.name);

  isConfigured(): boolean {
    return Boolean(getOcrBaseUrl());
  }

  async onModuleInit() {
    const baseUrl = getOcrBaseUrl();
    if (!baseUrl) {
      this.logger.log(
        'OCR_SERVICE_URL no configurada. Se usará la capa de texto nativa del PDF.',
      );
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), OCR_HEALTH_TIMEOUT_MS);
    try {
      const res = await fetch(`${baseUrl}/health`, {
        signal: controller.signal,
      });
      if (res.ok) {
        this.logger.log(`✔ Microservicio OCR activo en ${baseUrl}`);
        this.warnIfTesseractMissing(
          (await res.json().catch(() => null)) as OcrHealthBody | null,
        );
        return;
      }
      this.logger.warn(
        `Microservicio OCR respondió HTTP ${res.status} en ${baseUrl}/health`,
      );
    } catch (err: any) {
      this.logger.warn(
        `No se pudo verificar el microservicio OCR en ${baseUrl} (${err?.message}).`,
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  async extractText(
    fileBuffer: Buffer,
    originalFileName: string,
    limits: DocumentExtractionLimits,
  ): Promise<PlainTextExtraction | null> {
    const baseUrl = getOcrBaseUrl();
    if (!baseUrl) return null;

    for (const candidate of resolveCandidateUrls(baseUrl)) {
      const result = await this.requestExtraction(
        candidate,
        fileBuffer,
        originalFileName,
        limits,
      );
      if (result) return result;
    }

    this.logger.warn(
      `Microservicio OCR no disponible para '${originalFileName}'. Se usa texto nativo.`,
    );
    return null;
  }

  private async requestExtraction(
    baseUrl: string,
    fileBuffer: Buffer,
    originalFileName: string,
    limits: DocumentExtractionLimits,
  ): Promise<PlainTextExtraction | null> {
    const formData = new FormData();
    formData.append(
      'file',
      new Blob([new Uint8Array(fileBuffer)], { type: 'application/pdf' }),
      originalFileName,
    );
    formData.append('original_name', originalFileName);
    formData.append('full_ocr_page_limit', String(limits.fullOcrPageLimit));
    formData.append('batch_page_threshold', String(limits.batchPageThreshold));

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      getOcrRequestTimeoutMs(),
    );

    try {
      const response = await fetch(`${baseUrl}/extract`, {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });
      if (!response.ok) {
        this.logger.warn(`OCR ${baseUrl} respondió HTTP ${response.status}`);
        return null;
      }

      const data = await response.json();
      const rawText = String(data.rawText || data.raw_text || '');
      const pageCount = Number(data.pageCount || data.page_count || 1);
      this.logger.log(
        `OCR completado para '${originalFileName}' (${rawText.length} caracteres, ${pageCount} págs)`,
      );

      return {
        rawText,
        pageCount,
        extractionEngine:
          data.extractionEngine || data.extraction_engine || 'python_ocr',
        processingMode: parseProcessingMode(
          data.processingMode || data.processing_mode,
        ),
        pageTexts: parsePageTexts(data.pageTexts || data.page_texts),
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  /** Sin Tesseract el microservicio responde, pero las hojas escaneadas quedan sin texto. */
  private warnIfTesseractMissing(body: OcrHealthBody | null): void {
    const tesseract = body?.tesseract;
    if (!tesseract || tesseract.available) return;
    this.logger.warn(
      `⚠ El microservicio OCR no puede leer hojas escaneadas: ${tesseract.reason ?? 'Tesseract no disponible'}. Ver ocr-service/README.md.`,
    );
  }
}
