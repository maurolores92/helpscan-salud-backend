/** URL base del microservicio Python (OCR y herramientas de PDF), sin barra final. */
export const getOcrBaseUrl = (): string | null =>
  process.env.OCR_SERVICE_URL?.trim().replace(/\/+$/, '') || null;

/** Candidatos de URL: en desarrollo local el host `ocr:8000` de Docker se reemplaza por localhost. */
export const resolveCandidateUrls = (baseUrl: string): string[] =>
  baseUrl.includes('ocr:8000') ? [baseUrl, 'http://localhost:8000'] : [baseUrl];
