import { AuditAction } from '../../audit/audit.model';
import { CreateAuditLogDto } from '../../audit/audit.service';
import { Patient } from '../../patients/patient.model';
import { Document } from '../document.model';

type AssignedDocument = Pick<Document, 'id' | 'patientId' | 'originalName'>;
type AssignedPatient = Pick<Patient, 'id' | 'firstName' | 'lastName'>;

const patientName = (patient: AssignedPatient) =>
  `${patient.lastName}, ${patient.firstName}`;

/**
 * Un evento por documento cuyo paciente cambió, para que cada paciente vea en su historial
 * qué documentos se le asociaron o se le quitaron. Si el documento tenía otro paciente,
 * ese paciente también recibe un evento de desasociación.
 */
export const buildPatientAssignmentAuditEntries = (
  documents: AssignedDocument[],
  patient: AssignedPatient | null,
  companyId: number,
  userId?: number,
): CreateAuditLogDto[] =>
  documents.flatMap((document) => {
    const previousPatientId = document.patientId ?? null;
    const base = {
      action: AuditAction.UPDATE,
      entity: 'Document',
      entityId: document.id,
      companyId,
      userId,
      payload: {
        operation: 'assign_patient',
        documentId: document.id,
        previousPatientId,
        patientId: patient?.id ?? null,
      },
    };

    const unlinkPrevious: CreateAuditLogDto = {
      ...base,
      patientId: previousPatientId,
      description: `Documento '${document.originalName}' desasociado del paciente`,
    };
    if (!patient) return previousPatientId ? [unlinkPrevious] : [];

    const linkNew: CreateAuditLogDto = {
      ...base,
      patientId: patient.id,
      description: `Documento '${document.originalName}' asociado al paciente ${patientName(patient)}`,
    };
    return previousPatientId ? [unlinkPrevious, linkNew] : [linkNew];
  });
