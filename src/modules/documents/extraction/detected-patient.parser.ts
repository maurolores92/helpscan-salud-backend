import { PatientDocumentType } from '../../patients/patient.model';

/** Datos del paciente que la IA leyó en el documento (sin validar contra la base). */
export interface DetectedPatientData {
  lastName: string | null;
  firstName: string | null;
  documentType: PatientDocumentType | null;
  documentNumber: string | null;
  birthDate: string | null;
  affiliateNumber: string | null;
  healthInsurer: string | null;
  clinicalRecordNumber: string | null;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MIN_DOCUMENT_DIGITS = 6;
const MAX_DOCUMENT_DIGITS = 9;

const DOCUMENT_TYPE_ALIASES: Record<string, PatientDocumentType> = {
  DNI: PatientDocumentType.DNI,
  LC: PatientDocumentType.LC,
  LE: PatientDocumentType.LE,
  PASAPORTE: PatientDocumentType.PASSPORT,
  PASSPORT: PatientDocumentType.PASSPORT,
};

const text = (value: unknown, maxLength: number): string | null => {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const trimmed = String(value).replace(/\s+/g, ' ').trim();
  return trimmed ? trimmed.slice(0, maxLength) : null;
};

const toDocumentType = (value: unknown): PatientDocumentType | null =>
  DOCUMENT_TYPE_ALIASES[
    (typeof value === 'string' ? value : '')
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
  ] ?? null;

/** DNI/LC/LE: solo dígitos y con largo razonable; pasaporte: alfanumérico en mayúsculas. */
const toDocumentNumber = (
  value: unknown,
  type: PatientDocumentType | null,
): string | null => {
  const raw = text(value, 30);
  if (!raw) return null;
  if (type === PatientDocumentType.PASSPORT)
    return raw.toUpperCase().replace(/[^A-Z0-9]/g, '') || null;

  const digits = raw.replace(/\D/g, '');
  return digits.length >= MIN_DOCUMENT_DIGITS &&
    digits.length <= MAX_DOCUMENT_DIGITS
    ? digits
    : null;
};

/** "PEREZ, Juan Carlos" → apellido y nombre, cuando la IA solo devolvió el nombre completo. */
const splitFullName = (
  fullName: string | null,
): { lastName: string | null; firstName: string | null } => {
  if (!fullName?.includes(',')) return { lastName: null, firstName: null };
  const [lastName, firstName] = fullName
    .split(',', 2)
    .map((part) => text(part, 100));
  return { lastName, firstName };
};

/**
 * Normaliza el objeto `patient` que devuelve la IA.
 * Devuelve null si no hay ningún dato que sirva para identificar al paciente.
 */
export const normalizeDetectedPatient = (
  raw: unknown,
): DetectedPatientData | null => {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;

  const fromFullName = splitFullName(text(source.fullName, 200));
  const explicitType = toDocumentType(source.documentType);
  const documentNumber = toDocumentNumber(source.documentNumber, explicitType);
  const birthDate = text(source.birthDate, 10);

  const detected: DetectedPatientData = {
    lastName: text(source.lastName, 100) ?? fromFullName.lastName,
    firstName: text(source.firstName, 100) ?? fromFullName.firstName,
    documentType:
      explicitType ?? (documentNumber ? PatientDocumentType.DNI : null),
    documentNumber,
    birthDate: birthDate && ISO_DATE.test(birthDate) ? birthDate : null,
    affiliateNumber: text(source.affiliateNumber, 50),
    healthInsurer: text(source.healthInsurer, 100),
    clinicalRecordNumber: text(source.clinicalRecordNumber, 50),
  };

  const identifiable =
    Boolean(detected.lastName) ||
    Boolean(detected.documentNumber) ||
    Boolean(detected.affiliateNumber) ||
    Boolean(detected.clinicalRecordNumber);
  return identifiable ? detected : null;
};
