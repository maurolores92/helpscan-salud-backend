/**
 * Evalúa si el cuerpo de un correo sin adjuntos PDF contiene un documento clínico
 * o administrativo de salud que valga la pena convertir a PDF e ingresar.
 */
const DOCUMENT_KEYWORDS = [
  'historia clínica',
  'historia clinica',
  'epicrisis',
  'informe',
  'resultado',
  'laboratorio',
  'estudio',
  'diagnóstico',
  'diagnostico',
  'receta',
  'prescripción',
  'indicación',
  'orden médica',
  'derivación',
  'consentimiento',
  'certificado',
  'paciente',
  'dni',
  'obra social',
  'afiliado',
  'matrícula',
  'turno',
];

const IGNORE_PATTERNS = [
  'out of office',
  'fuera de la oficina',
  'respuesta automática',
  'automatic reply',
  'auto-reply',
  'delivery status notification',
  'undelivered mail',
];

const MIN_CONTENT_LENGTH = 25;
const MIN_MATCHED_SIGNALS = 2;

export interface EmailBodyDetectionResult {
  isDocument: boolean;
  reason: string;
  matchedSignals: string[];
}

const isNewsletter = (body: string): boolean =>
  ['unsubscribe', 'darse de baja', 'desuscribir'].some((marker) => body.includes(marker));

export const detectDocumentInEmailBody = (
  subject: string,
  bodyText: string,
): EmailBodyDetectionResult => {
  const normalizedBody = (bodyText || '').toLowerCase();
  const combined = `${(subject || '').toLowerCase()}\n${normalizedBody}`.trim();

  if (combined.length < MIN_CONTENT_LENGTH) {
    return { isDocument: false, reason: 'Contenido de texto demasiado breve.', matchedSignals: [] };
  }

  const ignored = IGNORE_PATTERNS.find((pattern) => combined.includes(pattern));
  if (ignored) {
    return {
      isDocument: false,
      reason: `Correo descartado por patrón de respuesta automática (${ignored}).`,
      matchedSignals: [],
    };
  }

  const matchedSignals = DOCUMENT_KEYWORDS.filter((keyword) => combined.includes(keyword));

  if (isNewsletter(normalizedBody) && matchedSignals.length < 3) {
    return {
      isDocument: false,
      reason: 'Detectado como boletín promocional o newsletter.',
      matchedSignals,
    };
  }

  if (matchedSignals.length >= MIN_MATCHED_SIGNALS) {
    return {
      isDocument: true,
      reason: `Documento detectado en texto (${matchedSignals.slice(0, 4).join(', ')}).`,
      matchedSignals,
    };
  }

  return {
    isDocument: false,
    reason: 'No se identificaron suficientes indicadores de un documento de salud.',
    matchedSignals,
  };
};
