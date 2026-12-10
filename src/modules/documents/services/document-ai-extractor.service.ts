import { Injectable, Logger } from '@nestjs/common';
import { readFileSync } from 'fs';
import { readDecryptedVaultFile } from '../../../common/utils/vault-crypto.util';
import { parsePdfBuffer } from '../helpers/pdf-parse.helper';
import { extractPdfPages } from '../helpers/pdf-page-tools.helper';
import { DOCUMENT_EXTRACTION_PROMPT } from '../extraction/document-extraction.prompt';
import {
  DocumentExtractionLimits,
  getDocumentExtractionLimits,
  HEADER_ONLY_LIMITS,
  resolveProcessingMode,
} from '../extraction/document-extraction.limits';
import {
  buildBatchResult,
  buildPlainTextResult,
  mapModelOutputToResult,
  parseJsonObjectFromModelOutput,
} from '../extraction/document-extraction-result.mapper';
import {
  DocumentExtractionResult,
  PlainTextExtraction,
} from '../extraction/document-extraction.types';
import {
  BATCH_PATIENT_PAGES,
  DocumentBatchPatientDetectorService,
} from './document-batch-patient-detector.service';
import { GeminiDocumentClient, GeminiMode } from './gemini-document.client';
import { PdfEditingLoaderService } from './pdf-editing-loader.service';
import { OcrServiceClient } from './ocr-service.client';

/** Por debajo de esta cantidad de caracteres se considera que el PDF es una imagen/escaneo. */
const MIN_NATIVE_TEXT_LENGTH = 80;
const MAX_GEMINI_VISION_PDF_BYTES = 15 * 1024 * 1024;
const RASTER_OCR_ENGINES = ['python_tesseract_ocr', 'python_ocr'];

/**
 * Extracción de documentos en dos etapas:
 * 1) Texto: microservicio OCR (si está configurado) o capa nativa del PDF.
 *    El OCR se limita: documentos chicos → primeras hojas; lotes grandes → solo encabezados.
 * 2) Clasificación y resumen con Gemini (texto o visión de las primeras hojas).
 *    Los lotes no se clasifican (se separan en documentos y cada uno lleva su tipo):
 *    de sus primeras hojas solo se detecta el paciente.
 * Sin IA disponible, el documento se indexa solo con su texto.
 */
@Injectable()
export class DocumentAiExtractorService {
  private readonly logger = new Logger(DocumentAiExtractorService.name);

  constructor(
    private readonly ocrClient: OcrServiceClient,
    private readonly geminiClient: GeminiDocumentClient,
    private readonly batchPatientDetector: DocumentBatchPatientDetectorService,
    private readonly pdfLoader: PdfEditingLoaderService,
  ) {}

  extractFromFile(
    fullFilePath: string,
    originalFileName: string,
    companyId?: number,
  ) {
    const fileBuffer =
      typeof companyId === 'number'
        ? readDecryptedVaultFile(fullFilePath, companyId)
        : readFileSync(fullFilePath);
    return this.extractFromBuffer(fileBuffer, originalFileName);
  }

  async extractFromBuffer(
    fileBuffer: Buffer,
    originalFileName: string,
  ): Promise<DocumentExtractionResult> {
    const limits = getDocumentExtractionLimits();
    const plain = await this.extractPlainText(
      fileBuffer,
      originalFileName,
      limits,
    );

    if (plain.processingMode === 'batch') {
      this.logger.log(
        `📚 '${originalFileName}' es un lote de ${plain.pageCount} hojas: se omite la clasificación con IA.`,
      );
      return this.buildBatchWithPatient(fileBuffer, plain, originalFileName);
    }
    if (!this.isAiEnabled()) return buildPlainTextResult(plain);

    const aiBuffer = await this.trimToFirstPages(
      fileBuffer,
      originalFileName,
      plain.pageCount,
      limits.fullOcrPageLimit,
    );
    const mode = this.resolveGeminiMode(plain, aiBuffer);
    if (!mode) return buildPlainTextResult(plain);

    try {
      const response = await this.geminiClient.generate({
        mode,
        prompt: DOCUMENT_EXTRACTION_PROMPT,
        text: plain.rawText,
        fileBuffer: aiBuffer,
        originalFileName,
        pageCount: plain.pageCount,
      });

      const parsed = parseJsonObjectFromModelOutput(response.outputText);
      if (!parsed) {
        this.logger.warn(
          `Respuesta de IA no parseable para '${originalFileName}'. Se indexa solo el texto.`,
        );
        return buildPlainTextResult(plain);
      }

      const result = mapModelOutputToResult({
        parsed,
        plain,
        engine: mode,
        tokensUsed: response.tokensUsed,
      });
      this.logger.log(
        `🧠 '${originalFileName}' clasificado como '${result.documentType}' (${response.model}, ${mode}, ${response.tokensUsed} tokens)`,
      );
      return result;
    } catch (err: any) {
      this.logger.warn(
        `Falló la IA para '${originalFileName}' (${err?.message}). Se indexa solo el texto.`,
      );
      return buildPlainTextResult(plain);
    }
  }

  /** Texto de cada hoja leyendo solo encabezados (para sugerir cómo separar un PDF ya cargado). */
  extractHeaderTexts(
    fileBuffer: Buffer,
    originalFileName: string,
  ): Promise<PlainTextExtraction> {
    return this.extractPlainText(
      fileBuffer,
      originalFileName,
      HEADER_ONLY_LIMITS,
    );
  }

  isAiEnabled(): boolean {
    const mode = (process.env.EXTRACTION_MODE || '').toLowerCase().trim();
    return Boolean(this.geminiClient.getApiKey()) && mode !== 'local';
  }

  /** Lote: sin clasificar, pero con el paciente leído de sus primeras hojas (si hay IA). */
  private async buildBatchWithPatient(
    fileBuffer: Buffer,
    plain: PlainTextExtraction,
    originalFileName: string,
  ): Promise<DocumentExtractionResult> {
    const batch = buildBatchResult(plain);
    if (!this.isAiEnabled()) return batch;

    const firstPagesPdf = await this.trimToFirstPages(
      fileBuffer,
      originalFileName,
      plain.pageCount,
      BATCH_PATIENT_PAGES,
    );
    const detection = await this.batchPatientDetector.detect({
      firstPagesPdf,
      plain,
      originalFileName,
    });

    return {
      ...batch,
      detectedPatient: detection.patient,
      tokensUsed: detection.tokensUsed,
    };
  }

  /** Visión para escaneos/imágenes (si el tamaño lo permite); texto para PDFs digitales. */
  private resolveGeminiMode(
    plain: PlainTextExtraction,
    fileBuffer: Buffer,
  ): GeminiMode | null {
    const printableChars = plain.rawText.replace(/\s+/g, '').length;
    const isRasterOrLowText =
      RASTER_OCR_ENGINES.includes(plain.extractionEngine) ||
      printableChars < MIN_NATIVE_TEXT_LENGTH;

    if (isRasterOrLowText && fileBuffer.length <= MAX_GEMINI_VISION_PDF_BYTES)
      return 'gemini_vision';
    if (printableChars > 0) return 'gemini_text';
    return null;
  }

  /** La IA solo necesita las primeras hojas para clasificar: se le envía un PDF recortado. */
  private async trimToFirstPages(
    fileBuffer: Buffer,
    fileName: string,
    pageCount: number,
    limit: number,
  ): Promise<Buffer> {
    if (pageCount <= limit) return fileBuffer;
    try {
      const source = await this.pdfLoader.load(fileBuffer, fileName);
      const pages = Array.from(
        { length: Math.min(limit, source.getPageCount()) },
        (_, index) => index + 1,
      );
      return await extractPdfPages(source, pages);
    } catch (err: any) {
      this.logger.warn(
        `No se pudo recortar el PDF para la IA (${err?.message}). Se envía completo.`,
      );
      return fileBuffer;
    }
  }

  private async extractPlainText(
    fileBuffer: Buffer,
    originalFileName: string,
    limits: DocumentExtractionLimits,
  ): Promise<PlainTextExtraction> {
    const ocrResult = await this.ocrClient.extractText(
      fileBuffer,
      originalFileName,
      limits,
    );
    if (ocrResult) return ocrResult;

    try {
      const parsed = await parsePdfBuffer(fileBuffer);
      const pageCount = Number(parsed?.numpages || 1);
      return {
        rawText: (parsed?.text || '').trim(),
        pageCount,
        extractionEngine: 'native_text',
        processingMode: resolveProcessingMode(pageCount, limits),
        pageTexts: [],
      };
    } catch (err: any) {
      this.logger.warn(
        `No se pudo leer la capa de texto de '${originalFileName}': ${err?.message}`,
      );
      return {
        rawText: '',
        pageCount: 1,
        extractionEngine: 'native_text',
        processingMode: 'full',
        pageTexts: [],
      };
    }
  }
}
