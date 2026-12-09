import { CreatePatientDto } from '../dto/create-patient.dto';
import { PatientDocumentType } from '../patient.model';

type PatientInput = Partial<CreatePatientDto>;

const normalizeText = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();

  return trimmed === '' ? null : trimmed;
};

/** DNI / LC / LE se guardan solo con dígitos para evitar duplicados por puntos o espacios. */
const normalizeDocumentNumber = (value: string, documentType?: PatientDocumentType): string => {
  const isNumericDocument = !documentType || documentType !== PatientDocumentType.PASSPORT;

  return isNumericDocument ? value.replace(/\D/g, '') : value.toUpperCase().replace(/\s/g, '');
};

/** CUIL normalizado como XX-XXXXXXXX-X. */
const normalizeCuil = (value: string): string => {
  const digits = value.replace(/\D/g, '');

  return digits.length === 11 ? `${digits.slice(0, 2)}-${digits.slice(2, 10)}-${digits.slice(10)}` : value;
};

/**
 * Limpia los datos de entrada de un paciente (función pura):
 * recorta textos, convierte vacíos en `null` y normaliza documento, CUIL y grupo sanguíneo.
 */
export const normalizePatientInput = <T extends PatientInput>(input: T): T => {
  const result = Object.fromEntries(
    Object.entries(input).map(([key, value]) => [key, normalizeText(value)]),
  ) as T;

  if (typeof result.documentNumber === 'string') {
    result.documentNumber = normalizeDocumentNumber(result.documentNumber, result.documentType);
  }
  if (typeof result.cuil === 'string') result.cuil = normalizeCuil(result.cuil);
  if (typeof result.bloodType === 'string') result.bloodType = result.bloodType.toUpperCase();
  if (typeof result.lastName === 'string') result.lastName = result.lastName.toUpperCase();

  return result;
};
