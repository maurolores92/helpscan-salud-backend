import { PatientDocumentType } from '../../patients/patient.model';
import { normalizeDetectedPatient } from './detected-patient.parser';

describe('normalizeDetectedPatient', () => {
  it('normaliza DNI con puntos y asume DNI si no se indica el tipo', () => {
    const detected = normalizeDetectedPatient({
      lastName: ' Pérez ',
      firstName: 'Juan Carlos',
      documentNumber: '30.123.456',
      birthDate: '1980-05-02',
      healthInsurer: 'IOMA',
    });

    expect(detected).toEqual({
      lastName: 'Pérez',
      firstName: 'Juan Carlos',
      documentType: PatientDocumentType.DNI,
      documentNumber: '30123456',
      birthDate: '1980-05-02',
      affiliateNumber: null,
      healthInsurer: 'IOMA',
      clinicalRecordNumber: null,
    });
  });

  it('separa "APELLIDO, Nombre" cuando solo viene el nombre completo', () => {
    const detected = normalizeDetectedPatient({ fullName: 'GOMEZ, Ana' });
    expect(detected).toMatchObject({ lastName: 'GOMEZ', firstName: 'Ana' });
  });

  it('descarta números de documento inválidos y fechas mal formadas', () => {
    const detected = normalizeDetectedPatient({
      lastName: 'Diaz',
      documentNumber: '12',
      birthDate: '02/05/1980',
    });
    expect(detected).toMatchObject({
      documentNumber: null,
      documentType: null,
      birthDate: null,
    });
  });

  it('conserva pasaportes alfanuméricos', () => {
    const detected = normalizeDetectedPatient({
      lastName: 'Silva',
      documentType: 'Pasaporte',
      documentNumber: 'ab 123456',
    });
    expect(detected).toMatchObject({
      documentType: PatientDocumentType.PASSPORT,
      documentNumber: 'AB123456',
    });
  });

  it('devuelve null si no hay nada que identifique al paciente', () => {
    expect(normalizeDetectedPatient(null)).toBeNull();
    expect(
      normalizeDetectedPatient({ firstName: 'Ana', healthInsurer: 'IOMA' }),
    ).toBeNull();
  });
});
