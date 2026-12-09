import { DetectedPatientData } from '../extraction/detected-patient.parser';
import {
  canCreatePatientFrom,
  isSamePersonName,
  normalizeIdentifier,
  normalizePersonName,
  pickNameMatch,
} from './patient-match.helper';

const detected = (
  overrides: Partial<DetectedPatientData> = {},
): DetectedPatientData => ({
  lastName: 'Pérez',
  firstName: 'Juan',
  documentType: null,
  documentNumber: null,
  birthDate: null,
  affiliateNumber: null,
  healthInsurer: null,
  clinicalRecordNumber: null,
  ...overrides,
});

const candidate = (
  id: number,
  lastName: string,
  firstName: string,
  birthDate: string | null = null,
) => ({
  id,
  lastName,
  firstName,
  documentNumber: String(id),
  birthDate,
});

describe('patient match helper', () => {
  it('normaliza nombres e identificadores', () => {
    expect(normalizePersonName(' Pérez  Ñandú-Gómez ')).toBe(
      'PEREZ NANDU GOMEZ',
    );
    expect(normalizeIdentifier('123456/01')).toBe('12345601');
  });

  it('reconoce el mismo nombre con acentos, segundo nombre o segundo apellido', () => {
    expect(
      isSamePersonName(detected(), candidate(1, 'PEREZ', 'Juan Carlos')),
    ).toBe(true);
    expect(
      isSamePersonName(
        detected({ lastName: 'Perez Gomez' }),
        candidate(1, 'PÉREZ', 'Juan'),
      ),
    ).toBe(true);
    expect(isSamePersonName(detected(), candidate(1, 'PEREYRA', 'Juan'))).toBe(
      false,
    );
    expect(isSamePersonName(detected(), candidate(1, 'PEREZ', 'Pedro'))).toBe(
      false,
    );
  });

  it('elige un único candidato, desempata por fecha de nacimiento y evita homónimos', () => {
    expect(
      pickNameMatch(detected(), [
        candidate(1, 'PEREZ', 'Juan'),
        candidate(2, 'PEREZ', 'Ana'),
      ]),
    ).toMatchObject({ id: 1 });
    expect(
      pickNameMatch(detected(), [
        candidate(1, 'PEREZ', 'Juan'),
        candidate(2, 'PEREZ', 'Juan'),
      ]),
    ).toBe('ambiguous');
    expect(
      pickNameMatch(detected({ birthDate: '1990-01-01' }), [
        candidate(1, 'PEREZ', 'Juan', '1980-01-01'),
        candidate(2, 'PEREZ', 'Juan', '1990-01-01'),
      ]),
    ).toMatchObject({ id: 2 });
    expect(pickNameMatch(detected(), [])).toBeNull();
  });

  it('solo crea pacientes con apellido, nombre y documento', () => {
    expect(canCreatePatientFrom(detected({ documentNumber: '30123456' }))).toBe(
      true,
    );
    expect(canCreatePatientFrom(detected())).toBe(false);
  });
});
