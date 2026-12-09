/**
 * Prompt para detectar SOLO el paciente en las primeras hojas de un lote escaneado.
 * Es una consulta chica: no clasifica ni resume el lote (eso se hace al separar hojas).
 */
export const BATCH_PATIENT_PROMPT = `Sos un asistente que lee documentación médica argentina (obra social IOMA y otras).
Te paso las primeras hojas de un lote escaneado. Identificá al PACIENTE al que se refiere la documentación.

Reglas:
- Devolvé solo datos que aparezcan explícitamente; no los deduzcas.
- "lastName" y "firstName" por separado. Si ves "APELLIDO, Nombre", separalos por la coma.
- "documentType": "DNI", "LC", "LE" o "PASAPORTE". "documentNumber" tal como figura.
- "birthDate" en formato YYYY-MM-DD.
- No confundas al paciente con el profesional, el titular de la obra social o un familiar.
- Si no hay un paciente identificable, devolvé "patient": null.

Devolvé ESTRICTAMENTE un objeto JSON válido (sin markdown ni texto adicional):
{
  "patient": {
    "lastName": "string o null",
    "firstName": "string o null",
    "documentType": "DNI | LC | LE | PASAPORTE o null",
    "documentNumber": "string o null",
    "birthDate": "YYYY-MM-DD o null",
    "affiliateNumber": "string o null",
    "healthInsurer": "string o null",
    "clinicalRecordNumber": "string o null"
  }
}`;
