import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Sequelize } from 'sequelize-typescript';
import { requireTenantCompanyId } from '../../../common/utils/tenant-scope.util';
import { AuditAction } from '../../audit/audit.model';
import { AuditService } from '../../audit/audit.service';
import { BenefitTypeRequirement } from '../../benefit-types/models/benefit-type-requirement.model';
import { Document } from '../../documents/document.model';
import { AttachCaseFileDocumentsDto } from '../dto/attach-case-file-documents.dto';
import { planBulkAttachment } from '../helpers/bulk-attachment.planner';
import { ChecklistProgress } from '../helpers/case-file-checklist.calculator';
import { CaseFileDocument } from '../models/case-file-document.model';
import { CaseFileStatusService } from './case-file-status.service';
import { CaseFilesService } from './case-files.service';
import { caseFileAuditContext } from '../helpers/case-file-audit-context';

export interface BulkAttachmentResult {
  attached: number;
  alreadyAttached: number;
  progress: ChecklistProgress;
}

/**
 * Adjunta varios documentos a un requisito del expediente y confirma su tipo de documento
 * (el del requisito). Los documentos deben estar asociados antes al paciente del expediente.
 */
@Injectable()
export class CaseFileBulkAttachmentService {
  constructor(
    @InjectModel(CaseFileDocument)
    private readonly attachmentModel: typeof CaseFileDocument,
    @InjectModel(BenefitTypeRequirement)
    private readonly requirementModel: typeof BenefitTypeRequirement,
    @InjectModel(Document) private readonly documentModel: typeof Document,
    private readonly sequelize: Sequelize,
    private readonly caseFilesService: CaseFilesService,
    private readonly statusService: CaseFileStatusService,
    private readonly auditService: AuditService,
  ) {}

  async attachMany(
    caseFileId: number,
    dto: AttachCaseFileDocumentsDto,
    user: any,
  ): Promise<BulkAttachmentResult> {
    const companyId = requireTenantCompanyId(user);
    const caseFile = await this.caseFilesService.findOwned(
      caseFileId,
      companyId,
    );
    const requirement = await this.requirementModel.findOne({
      where: { id: dto.requirementId, benefitTypeId: caseFile.benefitTypeId },
      attributes: ['id', 'documentTypeId', 'allowMultiple'],
    });
    if (!requirement) {
      throw new BadRequestException(
        'El requisito no corresponde al tipo de prestación del expediente',
      );
    }

    const documentIds = [...new Set(dto.documentIds)];
    const documents = await this.documentModel.findAll({
      where: { id: documentIds, companyId },
      attributes: ['id', 'patientId'],
    });
    if (documents.length !== documentIds.length) {
      throw new NotFoundException(
        'Uno o más documentos no existen o no están autorizados',
      );
    }

    const siblings = await this.attachmentModel.findAll({
      where: { caseFileId, requirementId: requirement.id },
      attributes: ['documentId'],
    });
    const plan = planBulkAttachment({
      documents: documentIds.map((id) =>
        documents.find((document) => document.id === id)!,
      ),
      caseFilePatientId: caseFile.patientId,
      attachedDocumentIds: siblings.map((sibling) => sibling.documentId),
      allowMultiple: requirement.allowMultiple,
    });
    if (plan.wrongPatient.length) {
      throw new BadRequestException(
        `${plan.wrongPatient.length} documento(s) no están asociados al paciente de este expediente. Asocialos primero desde el listado.`,
      );
    }
    if (plan.exceedsSingle) {
      throw new ConflictException(
        'Este requisito admite un solo documento. Quitá el actual o soltá un único documento.',
      );
    }

    await this.sequelize.transaction(async (transaction) => {
      await this.attachmentModel.bulkCreate(
        plan.toAttach.map((documentId, index) => ({
          caseFileId,
          requirementId: requirement.id,
          documentId,
          position: siblings.length + index + 1,
          attachedByUserId: user?.id ?? null,
        })) as never[],
        { transaction },
      );
      await this.documentModel.update(
        { clinicalDocumentTypeId: requirement.documentTypeId },
        { where: { id: documentIds, companyId }, transaction },
      );
    });

    await this.auditService.log({
      action: AuditAction.ATTACH,
      ...caseFileAuditContext(caseFile),
      companyId,
      userId: user?.id,
      description: `${plan.toAttach.length} documentos adjuntados al expediente #${caseFileId}`,
      payload: {
        operation: 'attach_documents',
        requirementId: requirement.id,
        documentTypeId: requirement.documentTypeId,
        documentIds: plan.toAttach,
      },
    });

    return {
      attached: plan.toAttach.length,
      alreadyAttached: plan.alreadyAttached.length,
      progress: await this.statusService.refresh(caseFile, user),
    };
  }
}
