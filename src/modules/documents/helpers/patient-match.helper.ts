import { DetectedPatientData } from '../extraction/detected-patient.parser';

/** Cómo se llegó al paciente sugerido, de más a menos confiable. */
export type PatientMatchMethod =
  | 'document_number'
  | 'affiliate_number'
  | 'clinical_record_number'
  | 'name'
  | 'created';

export interface PatientMatchInfo {
  method: PatientMatchMethod;
  /** El paciente se creó a partir de este documento. */
  createdPatient: boolean;
  /** Coincide el nombre pero el documento leído es distinto (posible error de lectura u homónimo). */
  documentNumberMismatch: boolean;
}

export interface PatientNameCandidate {
  id: number;
  lastName: string;
  firstName: string;
  documentNumber: string;
  birthDate: string | null;
}

/** "Pérez  Ñandú-Gómez" → "PEREZ NANDU GOMEZ": sin acentos, mayúsculas y solo letras. */
export const normalizePersonName = (value: string | null | undefined): string =>
  (value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Solo letras y dígitos en mayúsculas (N° de afiliado: "123456/01" = "12345601"). */
export const normalizeIdentifier = (value: string | null | undefined): string =>
  (value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Primer apellido normalizado, para buscar candidatos en la base. */
export const lastNameSearchToken = (lastName: string | null): string | null =>
  normalizePersonName(lastName).split(' ')[0] || null;

const tokens = (value: string) =>
  new Set(normalizePersonName(value).split(' ').filter(Boolean));

/**
 * Mismo apellido (todas las palabras del más corto están en el otro) y al menos un nombre en común.
 * Tolera segundos nombres o apellidos que figuran en un lado y no en el otro.
 */
export const isSamePersonName = (
  detected: Pick<DetectedPatientData, 'lastName' | 'firstName'>,
  candidate: Pick<PatientNameCandidate, 'lastName' | 'firstName'>,
): boolean => {
  if (!detected.lastName || !detected.firstName) return false;
  const [detectedLast, candidateLast] = [
    tokens(detected.lastName),
    tokens(candidate.lastName),
  ];
  const [shorter, longer] =
    detectedLast.size <= candidateLast.size
      ? [detectedLast, candidateLast]
      : [candidateLast, detectedLast];
  const sameLastName =
    shorter.size > 0 && [...shorter].every((token) => longer.has(token));
  const candidateFirst = tokens(candidate.firstName);
  const sharesFirstName = [...tokens(detected.firstName)].some((token) =>
    candidateFirst.has(token),
  );

  return sameLastName && sharesFirstName;
};

/**
 * Elige el único candidato por nombre. Si hay varios, desempata por fecha de nacimiento;
 * si sigue habiendo más de uno, no se sugiere ninguno (homónimos).
 */
export const pickNameMatch = (
  detected: DetectedPatientData,
  candidates: PatientNameCandidate[],
): PatientNameCandidate | 'ambiguous' | null => {
  const byName = candidates.filter((candidate) =>
    isSamePersonName(detected, candidate),
  );
  if (byName.length <= 1) return byName[0] ?? null;

  const byBirthDate = detected.birthDate
    ? byName.filter((candidate) => candidate.birthDate === detected.birthDate)
    : [];
  return byBirthDate.length === 1 ? byBirthDate[0] : 'ambiguous';
};

/** Para crear un paciente hacen falta apellido, nombre y número de documento. */
export const canCreatePatientFrom = (detected: DetectedPatientData): boolean =>
  Boolean(detected.lastName && detected.firstName && detected.documentNumber);
