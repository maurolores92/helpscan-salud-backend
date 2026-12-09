import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { BenefitTypeRequirement } from '../../benefit-types/models/benefit-type-requirement.model';
import { NotificationsService } from '../../notifications/notifications.service';
import {
  calculateChecklistProgress,
  ChecklistProgress,
} from '../helpers/case-file-checklist.calculator';
import { CaseFileDocument } from '../models/case-file-document.model';
import { CaseFile, CaseFileStatus } from '../models/case-file.model';

/**
 * Recalcula el estado de un expediente a partir de su checklist
 * y avisa cuando pasa a estar completo.
 */
@Injectable()
export class CaseFileStatusService {
  constructor(
    @InjectModel(BenefitTypeRequirement)
    private readonly requirementModel: typeof BenefitTypeRequirement,
    @InjectModel(CaseFileDocument)
    private readonly attachmentModel: typeof CaseFileDocument,
    private readonly notificationsService: NotificationsService,
  ) {}

  async refresh(caseFile: CaseFile, user: any): Promise<ChecklistProgress> {
    const [requirements, attachments] = await Promise.all([
      this.requirementModel.findAll({
        where: { benefitTypeId: caseFile.benefitTypeId },
        attributes: ['id', 'position', 'isRequired'],
      }),
      this.attachmentModel.findAll({
        where: { caseFileId: caseFile.id },
        attributes: ['requirementId'],
      }),
    ]);

    const progress = calculateChecklistProgress(requirements, attachments);
    const nextStatus = progress.isComplete
      ? CaseFileStatus.COMPLETE
      : CaseFileStatus.IN_PROGRESS;
    if (nextStatus === caseFile.status) return progress;

    await caseFile.update({
      status: nextStatus,
      completedAt: progress.isComplete ? new Date() : null,
    });

    if (progress.isComplete) await this.notifyCompleted(caseFile, user);

    return progress;
  }

  private async notifyCompleted(caseFile: CaseFile, user: any): Promise<void> {
    await this.notificationsService.dispatch({
      type: 'case_file.completed',
      title: '✅ Expediente completo',
      body: `El expediente #${caseFile.id} reúne todos los documentos obligatorios y está listo para enviar`,
      companyId: caseFile.companyId,
      actorUser: user?.id ? { id: user.id } : null,
      targetUserId: caseFile.createdByUserId,
      extraData: {
        caseFileId: caseFile.id,
        link: `/case-files/${caseFile.id}`,
      },
    });
  }
}
