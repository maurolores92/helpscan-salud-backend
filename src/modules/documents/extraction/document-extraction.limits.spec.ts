import {
  getDocumentExtractionLimits,
  HEADER_ONLY_LIMITS,
  resolveProcessingMode,
} from './document-extraction.limits';
import { buildPageSnippets } from './document-split-suggestion.prompt';

describe('document extraction limits', () => {
  const original = { ...process.env };
  afterEach(() => {
    process.env = { ...original };
  });

  it('usa valores por defecto (3 hojas completas, lote desde 6 hojas)', () => {
    delete process.env.OCR_FULL_PAGE_LIMIT;
    delete process.env.DOCUMENT_BATCH_PAGE_THRESHOLD;
    const limits = getDocumentExtractionLimits();

    expect(limits).toEqual({ fullOcrPageLimit: 3, batchPageThreshold: 5 });
    expect(resolveProcessingMode(3, limits)).toBe('full');
    expect(resolveProcessingMode(4, limits)).toBe('limited');
    expect(resolveProcessingMode(6, limits)).toBe('batch');
  });

  it('respeta la configuración por entorno e ignora valores inválidos', () => {
    process.env.OCR_FULL_PAGE_LIMIT = '2';
    process.env.DOCUMENT_BATCH_PAGE_THRESHOLD = 'abc';

    expect(getDocumentExtractionLimits()).toEqual({
      fullOcrPageLimit: 2,
      batchPageThreshold: 5,
    });
  });

  it('el modo solo encabezados trata cualquier PDF como lote', () => {
    expect(resolveProcessingMode(1, HEADER_ONLY_LIMITS)).toBe('batch');
  });

  it('recorta el texto por hoja según el tamaño del lote', () => {
    const long = 'a'.repeat(1000);
    expect(buildPageSnippets([long])[0]).toHaveLength(400);
    expect(buildPageSnippets(Array(2000).fill(long))[0]).toHaveLength(120);
    expect(buildPageSnippets(['  hola \n  mundo '])).toEqual(['hola mundo']);
  });
});
