import { buildPatientAssignmentAuditEntries } from './patient-assignment-audit.builder';

const patient = { id: 9, firstName: 'Ana', lastName: 'Pérez' } as any;
const doc = (id: number, patientId: number | null) =>
  ({ id, patientId, originalName: `doc-${id}.pdf` }) as any;

describe('buildPatientAssignmentAuditEntries', () => {
  it('debe generar un evento por documento vinculado al paciente nuevo', () => {
    const entries = buildPatientAssignmentAuditEntries(
      [doc(1, null), doc(2, null)],
      patient,
      7,
      3,
    );

    expect(entries).toHaveLength(2);
    expect(entries.map((entry) => entry.entityId)).toEqual([1, 2]);
    expect(entries.every((entry) => entry.patientId === 9)).toBe(true);
    expect(entries[0].companyId).toBe(7);
    expect(entries[0].userId).toBe(3);
  });

  it('debe registrar, al reasignar, la desasociación en el paciente anterior y la asociación en el nuevo', () => {
    const entries = buildPatientAssignmentAuditEntries(
      [doc(1, 4)],
      patient,
      7,
      3,
    );

    expect(entries.map((entry) => entry.patientId)).toEqual([4, 9]);
  });

  it('debe registrar, al desasociar, el evento solo en el paciente anterior', () => {
    const entries = buildPatientAssignmentAuditEntries(
      [doc(1, 4), doc(2, null)],
      null,
      7,
      3,
    );

    expect(entries).toHaveLength(1);
    expect(entries[0].patientId).toBe(4);
  });
});
