/** Presupuesto total de caracteres de encabezados enviados a la IA (≈ 50k tokens). */
const MAX_TOTAL_SNIPPET_CHARS = 200_000;
const MAX_CHARS_PER_PAGE = 400;
const MIN_CHARS_PER_PAGE = 120;

export interface SplitSuggestionTypeOption {
  id: number;
  name: string;
  description: string | null;
}

/** Recorta el texto de cada hoja para que el lote completo entre en una sola consulta. */
export const buildPageSnippets = (pageTexts: string[]): string[] => {
  const perPage = Math.max(
    MIN_CHARS_PER_PAGE,
    Math.min(
      MAX_CHARS_PER_PAGE,
      Math.floor(MAX_TOTAL_SNIPPET_CHARS / Math.max(1, pageTexts.length)),
    ),
  );
  return pageTexts.map((text) =>
    (text || '').replace(/\s+/g, ' ').trim().slice(0, perPage),
  );
};

const formatTypes = (types: SplitSuggestionTypeOption[]): string =>
  types.length
    ? types
        .map(
          (type) =>
            `- id ${type.id}: ${type.name}${type.description ? ` (${type.description.slice(0, 120)})` : ''}`,
        )
        .join('\n')
    : '(la institución no cargó tipos de documento: usá null)';

const formatPages = (snippets: string[]): string =>
  snippets
    .map(
      (text, index) =>
        `--- Hoja ${index + 1} ---\n${text || '(sin texto legible)'}`,
    )
    .join('\n');

/** Prompt para dividir un lote escaneado en documentos a partir del encabezado de cada hoja. */
export const buildSplitSuggestionPrompt = (
  pageTexts: string[],
  types: SplitSuggestionTypeOption[],
): string => `Sos un asistente que organiza lotes de documentación médica escaneada para presentar ante una obra social.
Recibís el texto del encabezado de cada hoja de un PDF escaneado, en el orden del escaneo.
Tu tarea es dividir el lote en documentos.

Criterios:
- Un documento nuevo empieza cuando aparece un encabezado nuevo (membrete, título, tipo de formulario) o cambia el paciente, la fecha o quien lo emite.
- Las hojas de continuación (sin encabezado, "hoja 2 de 3", texto que sigue) pertenecen al documento anterior.
- Las hojas sin texto legible suelen ser continuación o dorso: unilas al documento anterior salvo que haya un motivo claro.

Tipos de documento de la institución (usá el id; si ninguno corresponde, null):
${formatTypes(types)}

Respondé SOLO con JSON, sin texto adicional:
{"groups":[{"startPage":1,"endPage":2,"documentTypeId":3,"title":"Orden médica","confidence":0.9}]}

Reglas del JSON:
- Rangos contiguos, sin superposición, en orden y cubriendo todas las hojas (1 a ${pageTexts.length}).
- "title": breve (máximo 80 caracteres), describe el documento.
- "confidence": entre 0 y 1, qué tan seguro estás del tipo y de los límites.

Hojas:
${formatPages(buildPageSnippets(pageTexts))}`;
