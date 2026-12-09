import { Injectable, Logger, OnModuleInit } from '@nestjs/common';

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash';
const FALLBACK_MODELS = ['gemini-3.5-flash', 'gemini-flash-lite-latest', 'gemini-flash-latest'];
const RETRYABLE_STATUS_CODES = [404, 429, 503];
const MAX_TEXT_CHARS = 50_000;
const MAX_AUXILIARY_OCR_CHARS = 15_000;

export type GeminiMode = 'gemini_text' | 'gemini_vision';

export interface GeminiGenerateParams {
  mode: GeminiMode;
  prompt: string;
  text: string;
  fileBuffer: Buffer;
  originalFileName: string;
  pageCount: number;
}

export interface GeminiGenerateResult {
  outputText: string;
  tokensUsed: number;
  model: string;
}

const buildRequestParts = (params: GeminiGenerateParams): any[] => {
  const header = `Nombre del archivo: ${params.originalFileName}\nCantidad de páginas: ${params.pageCount}`;

  if (params.mode === 'gemini_text') {
    return [{ text: `${params.prompt}\n\n${header}\n\nTexto extraído:\n${params.text.slice(0, MAX_TEXT_CHARS)}` }];
  }

  const auxiliaryText = params.text.trim()
    ? `\n\nTexto OCR auxiliar (puede contener errores; priorizá la imagen):\n${params.text.slice(0, MAX_AUXILIARY_OCR_CHARS)}`
    : '';

  return [
    { inlineData: { mimeType: 'application/pdf', data: params.fileBuffer.toString('base64') } },
    { text: `${params.prompt}\n\n${header}${auxiliaryText}` },
  ];
};

/**
 * Cliente HTTP de Google Gemini con cascada de modelos ante indisponibilidad (404/429/503).
 */
@Injectable()
export class GeminiDocumentClient implements OnModuleInit {
  private readonly logger = new Logger(GeminiDocumentClient.name);

  getApiKey(): string | null {
    return process.env.GEMINI_API_KEY?.trim() || null;
  }

  onModuleInit() {
    if (this.getApiKey()) {
      this.logger.log(`✔ Gemini configurado (modelo primario: ${this.getPrimaryModel()})`);
      return;
    }
    this.logger.warn('GEMINI_API_KEY no configurada: los documentos se indexarán solo con su texto.');
  }

  generate(params: GeminiGenerateParams): Promise<GeminiGenerateResult> {
    return this.requestJson(buildRequestParts(params), 4096);
  }

  /** Consulta de solo texto con un prompt ya armado (respuesta JSON). */
  generateFromPrompt(prompt: string, maxOutputTokens = 8192): Promise<GeminiGenerateResult> {
    return this.requestJson([{ text: prompt }], maxOutputTokens);
  }

  private async requestJson(parts: any[], maxOutputTokens: number): Promise<GeminiGenerateResult> {
    const apiKey = this.getApiKey();
    if (!apiKey) throw new Error('GEMINI_API_KEY no configurada');

    const body = JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: 0.1, responseMimeType: 'application/json', maxOutputTokens },
    });

    let lastError: Error | null = null;
    for (const model of this.getCandidateModels()) {
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            body,
          },
        );

        if (!response.ok) {
          const errorBody = (await response.text()).slice(0, 250);
          lastError = new Error(`HTTP ${response.status} en '${model}': ${errorBody}`);
          if (RETRYABLE_STATUS_CODES.includes(response.status)) {
            this.logger.warn(`Modelo '${model}' devolvió HTTP ${response.status}. Probando el siguiente...`);
            continue;
          }
          throw lastError;
        }

        const json = await response.json();
        return {
          outputText: json?.candidates?.[0]?.content?.parts?.[0]?.text || '{}',
          tokensUsed: Number(json?.usageMetadata?.totalTokenCount || 0),
          model,
        };
      } catch (err: any) {
        lastError = err;
        this.logger.warn(`Error con modelo '${model}': ${err?.message}`);
      }
    }

    throw lastError || new Error('Ningún modelo Gemini respondió exitosamente');
  }

  private getPrimaryModel(): string {
    return process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  }

  private getCandidateModels(): string[] {
    return Array.from(new Set([this.getPrimaryModel(), ...FALLBACK_MODELS]));
  }
}
