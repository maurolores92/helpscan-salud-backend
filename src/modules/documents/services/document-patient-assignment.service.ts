import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { requireTenantCompanyId } from '../../../common/utils/tenant-scope.util';
import { AuditAction } from '../../audit/audit.model';
import { AuditService } from '../../audit/audit.service';
import { CaseFileDocument } from '../../case-files/models/case-file-document.model';
import { CaseFile } from '../../case-files/models/case-file.model';
import { Patient } from '../../patients/patient.model';
import { Document } from '../document.model';
import { AssignDocumentsPatientDto } from '../dto/assign-documents-patient.dto';

export interface PatientAssignmentResult {
  updated: number;
  patient: Pick<Patient, 'id' | 'firstName' | 'lastName'> | null;
}

/**
 * Asocia documentos a un paciente desde el listado de Documentos.
 * Es el paso previo para adjuntarlos al expediente de ese paciente.
 */
@Injectable()
export class DocumentPatientAssignmentService {
  constructor(
    @InjectModel(Document) private readonly documentModel: typeof Document,
    @InjectModel(Patient) private readonly patientModel: typeof Patient,
    @InjectModel(CaseFileDocument)
    private readonly attachmentModel: typeof CaseFileDocument,
    private readonly auditService: AuditService,
  ) {}

  async assign(
    dto: AssignDocumentsPatientDto,
    user: any,
  ): Promise<PatientAssignmentResult> {
    const companyId = requireTenantCompanyId(user);
    const documentIds = [...new Set(dto.documentIds)];
    const patient = dto.patientId
      ? await this.findPatient(dto.patientId, companyId)
      : null;

    const documents = await this.documentModel.findAll({
      where: { id: documentIds, companyId },
      attributes: ['id', 'patientId', 'originalName'],
    });
    if (documents.length !== documentIds.length) {
      throw new NotFoundException(
        'Uno o más documentos no existen o no están autorizados',
      );
    }

    const changing = documents.filter(
      (document) => document.patientId !== (patient?.id ?? null),
    );
    await this.assertNotAttachedToOtherPatient(changing, patient?.id ?? null);

    if (changing.length) {
      await this.documentModel.update(
        { patientId: patient?.id ?? null },
        { where: { id: changing.map((document) => document.id), companyId } },
      );
      await this.auditService.log({
        action: AuditAction.UPDATE,
        entity: 'Document',
        companyId,
        userId: user?.id,
        description: patient
          ? `${changing.length} documentos asociados al paciente #${patient.id}`
          : `${changing.length} documentos desasociados de su paciente`,
        payload: {
          operation: 'assign_patient',
          patientId: patient?.id ?? null,
          documentIds: changing.map((document) => document.id),
        },
      });
    }

    // Asignar un paciente resuelve cualquier sugerencia pendiente de esos documentos.
    if (patient) {
      await this.documentModel.update(
        { suggestedPatientId: null, patientMatch: null },
        { where: { id: documentIds, companyId } },
      );
    }

    return {
      updated: changing.length,
      patient: patient
        ? {
            id: patient.id,
            firstName: patient.firstName,
            lastName: patient.lastName,
          }
        : null,
    };
  }

  private async findPatient(
    patientId: number,
    companyId: number,
  ): Promise<Patient> {
    const patient = await this.patientModel.findOne({
      where: { id: patientId, companyId },
      attributes: ['id', 'firstName', 'lastName'],
    });
    if (!patient) {
      throw new NotFoundException('Paciente no encontrado o no autorizado');
    }

    return patient;
  }

  /** Un documento ya adjunto al expediente de un paciente no puede pasar a otro paciente. */
  private async assertNotAttachedToOtherPatient(
    documents: Document[],
    patientId: number | null,
  ) {
    if (!documents.length) return;

    const attachments = await this.attachmentModel.findAll({
      where: { documentId: documents.map((document) => document.id) },
      attributes: ['documentId'],
      include: [
        {
          model: CaseFile,
          attributes: ['id', 'patientId'],
          where: patientId ? { patientId: { [Op.ne]: patientId } } : {},
          required: true,
        },
      ],
    });
    if (!attachments.length) return;

    const blockedIds = new Set(
      attachments.map((attachment) => attachment.documentId),
    );
    const names = documents
      .filter((document) => blockedIds.has(document.id))
      .slice(0, 3)
      .map((document) => `'${document.originalName}'`)
      .join(', ');
    throw new ConflictException(
      `${blockedIds.size} documento(s) ya están en el expediente de otro paciente (${names}). Quitalos del expediente primero.`,
    );
  }
}
