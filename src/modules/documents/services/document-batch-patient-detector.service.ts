import { Injectable, Logger } from '@nestjs/common';
import { BATCH_PATIENT_PROMPT } from '../extraction/batch-patient.prompt';
import {
  DetectedPatientData,
  normalizeDetectedPatient,
} from '../extraction/detected-patient.parser';
import { parseJsonObjectFromModelOutput } from '../extraction/document-extraction-result.mapper';
import { PlainTextExtraction } from '../extraction/document-extraction.types';
import { GeminiDocumentClient, GeminiMode } from './gemini-document.client';

/** Hojas del lote que se envían a la IA para buscar al paciente. */
export const BATCH_PATIENT_PAGES = 2;
const MAX_VISION_PDF_BYTES = 15 * 1024 * 1024;

export interface BatchPatientDetection {
  patient: DetectedPatientData | null;
  tokensUsed: number;
}

const NO_DETECTION: BatchPatientDetection = { patient: null, tokensUsed: 0 };

/**
 * Detecta al paciente de un lote escaneado mirando solo sus primeras hojas.
 * Usa visión (no depende del OCR) y, si el PDF es muy pesado, el texto de los encabezados.
 */
@Injectable()
export class DocumentBatchPatientDetectorService {
  private readonly logger = new Logger(
    DocumentBatchPatientDetectorService.name,
  );

  constructor(private readonly geminiClient: GeminiDocumentClient) {}

  async detect(params: {
    firstPagesPdf: Buffer;
    plain: PlainTextExtraction;
    originalFileName: string;
  }): Promise<BatchPatientDetection> {
    const text = params.plain.pageTexts
      .slice(0, BATCH_PATIENT_PAGES)
      .join('\n\n');
    const mode = this.resolveMode(params.firstPagesPdf, text);
    if (!mode) return NO_DETECTION;

    try {
      const response = await this.geminiClient.generate({
        mode,
        prompt: BATCH_PATIENT_PROMPT,
        text,
        fileBuffer: params.firstPagesPdf,
        originalFileName: params.originalFileName,
        pageCount: Math.min(BATCH_PATIENT_PAGES, params.plain.pageCount),
      });
      const parsed = parseJsonObjectFromModelOutput(response.outputText);
      const patient = normalizeDetectedPatient(parsed?.patient);
      this.logger.log(
        `🧑 Paciente ${patient ? 'detectado' : 'no identificado'} en el lote '${params.originalFileName}' (${mode}, ${response.tokensUsed} tokens)`,
      );

      return { patient, tokensUsed: response.tokensUsed };
    } catch (err: any) {
      this.logger.warn(
        `No se pudo detectar el paciente del lote '${params.originalFileName}' (${err?.message}).`,
      );
      return NO_DETECTION;
    }
  }

  private resolveMode(pdf: Buffer, text: string): GeminiMode | null {
    if (pdf.length <= MAX_VISION_PDF_BYTES) return 'gemini_vision';
    return text.trim() ? 'gemini_text' : null;
  }
}
