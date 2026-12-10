import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { requireTenantCompanyId } from '../../../common/utils/tenant-scope.util';
import { AuditAction } from '../../audit/audit.model';
import { AuditService } from '../../audit/audit.service';
import { BenefitTypeRequirement } from '../../benefit-types/models/benefit-type-requirement.model';
import { Document } from '../../documents/document.model';
import { assertNotSigned } from '../../documents/helpers/signed-document.guard';
import { AttachCaseFileDocumentDto } from '../dto/attach-case-file-document.dto';
import { ChecklistProgress } from '../helpers/case-file-checklist.calculator';
import { CaseFileDocument } from '../models/case-file-document.model';
import { CaseFile } from '../models/case-file.model';
import { CaseFileStatusService } from './case-file-status.service';
import { CaseFilesService } from './case-files.service';

/** Adjunta y quita documentos de los requisitos de un expediente, recalculando su estado. */
@Injectable()
export class CaseFileDocumentsService {
  constructor(
    @InjectModel(CaseFileDocument)
    private readonly attachmentModel: typeof CaseFileDocument,
    @InjectModel(BenefitTypeRequirement)
    private readonly requirementModel: typeof BenefitTypeRequirement,
    @InjectModel(Document) private readonly documentModel: typeof Document,
    private readonly caseFilesService: CaseFilesService,
    private readonly statusService: CaseFileStatusService,
    private readonly auditService: AuditService,
  ) {}

  async attach(
    caseFileId: number,
    dto: AttachCaseFileDocumentDto,
    user: any,
  ): Promise<{ attachmentId: number; progress: ChecklistProgress }> {
    const companyId = requireTenantCompanyId(user);
    const caseFile = await this.caseFilesService.findOwned(
      caseFileId,
      companyId,
    );
    const requirement = await this.findRequirement(caseFile, dto.requirementId);
    const document = await this.findAttachableDocument(
      caseFile,
      dto.documentId,
      companyId,
    );

    const siblings = await this.attachmentModel.findAll({
      where: { caseFileId, requirementId: requirement.id },
      attributes: ['id', 'documentId'],
    });
    if (siblings.some((sibling) => sibling.documentId === document.id)) {
      throw new ConflictException(
        'El documento ya está adjunto a este requisito',
      );
    }
    if (!requirement.allowMultiple && siblings.length) {
      throw new ConflictException(
        'Este requisito admite un solo documento. Quitá el actual para reemplazarlo.',
      );
    }

    const attachment = await this.attachmentModel.create({
      caseFileId,
      requirementId: requirement.id,
      documentId: document.id,
      position: siblings.length + 1,
      attachedByUserId: user?.id ?? null,
    });
    if (!document.patientId)
      await document.update({ patientId: caseFile.patientId });

    await this.auditService.log({
      action: AuditAction.UPDATE,
      entity: 'CaseFile',
      entityId: caseFileId,
      companyId,
      userId: user?.id,
      description: `Documento #${document.id} adjuntado al expediente #${caseFileId}`,
      payload: {
        operation: 'attach_document',
        requirementId: requirement.id,
        documentId: document.id,
      },
    });

    const progress = await this.statusService.refresh(caseFile, user);

    return { attachmentId: attachment.id, progress };
  }

  async detach(
    caseFileId: number,
    attachmentId: number,
    user: any,
  ): Promise<{ progress: ChecklistProgress }> {
    const companyId = requireTenantCompanyId(user);
    const caseFile = await this.caseFilesService.findOwned(
      caseFileId,
      companyId,
    );
    const attachment = await this.attachmentModel.findOne({
      where: { id: attachmentId, caseFileId },
      include: [
        {
          model: Document,
          as: 'document',
          attributes: ['id', 'originalName', 'signedAt'],
        },
      ],
    });
    if (!attachment)
      throw new NotFoundException(
        'El documento no está adjunto a este expediente',
      );
    if (attachment.document) {
      assertNotSigned([attachment.document], 'quitar del expediente');
    }

    const { requirementId, documentId } = attachment;
    await attachment.destroy();

    await this.auditService.log({
      action: AuditAction.UPDATE,
      entity: 'CaseFile',
      entityId: caseFileId,
      companyId,
      userId: user?.id,
      description: `Documento #${documentId} quitado del expediente #${caseFileId}`,
      payload: { operation: 'detach_document', requirementId, documentId },
    });

    return { progress: await this.statusService.refresh(caseFile, user) };
  }

  private async findRequirement(
    caseFile: CaseFile,
    requirementId: number,
  ): Promise<BenefitTypeRequirement> {
    const requirement = await this.requirementModel.findOne({
      where: { id: requirementId, benefitTypeId: caseFile.benefitTypeId },
      attributes: ['id', 'allowMultiple'],
    });
    if (!requirement)
      throw new BadRequestException(
        'El requisito no corresponde al tipo de prestación del expediente',
      );

    return requirement;
  }

  /** El documento debe ser de la institución y no estar asignado a otro paciente. */
  private async findAttachableDocument(
    caseFile: CaseFile,
    documentId: number,
    companyId: number,
  ): Promise<Document> {
    const document = await this.documentModel.findOne({
      where: { id: documentId, companyId },
      attributes: ['id', 'patientId'],
    });
    if (!document)
      throw new NotFoundException('Documento no encontrado o no autorizado');
    if (document.patientId && document.patientId !== caseFile.patientId) {
      throw new ConflictException('El documento pertenece a otro paciente');
    }

    return document;
  }
}
