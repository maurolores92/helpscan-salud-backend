import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { requireTenantCompanyId } from '../../../common/utils/tenant-scope.util';
import { AuditAction } from '../../audit/audit.model';
import { AuditService } from '../../audit/audit.service';
import { BenefitTypeRequirement } from '../../benefit-types/models/benefit-type-requirement.model';
import { Document } from '../../documents/document.model';
import { SavePageSelectionsDto } from '../dto/save-page-selections.dto';
import { ChecklistProgress } from '../helpers/case-file-checklist.calculator';
import {
  findDiscardedPage,
  findPageOutOfRange,
  findSharedPage,
  uniquePages,
} from '../helpers/page-selection.validator';
import { CaseFileDocument } from '../models/case-file-document.model';
import { CaseFile } from '../models/case-file.model';
import { CaseFileStatusService } from './case-file-status.service';
import { CaseFilesService } from './case-files.service';
import { caseFileAuditContext } from '../helpers/case-file-audit-context';

export interface PageSelectionView {
  id: number;
  requirementId: number;
  pages: number[];
  title: string | null;
}

const toView = (attachment: CaseFileDocument): PageSelectionView => ({
  id: attachment.id,
  requirementId: attachment.requirementId,
  pages: attachment.pages ?? [],
  title: attachment.title,
});

/**
 * Asociación de hojas de un lote escaneado con los tipos de documento (requisitos) del expediente.
 * Las selecciones cuentan para el checklist, pero no generan archivos hasta que el expediente
 * está completo (ver `CaseFileDocumentGenerationService`).
 */
@Injectable()
export class CaseFilePageSelectionsService {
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

  async findForDocument(
    caseFileId: number,
    documentId: number,
    user: any,
  ): Promise<PageSelectionView[]> {
    const companyId = requireTenantCompanyId(user);
    await this.caseFilesService.findOwned(caseFileId, companyId);
    const selections = await this.attachmentModel.findAll({
      where: { caseFileId, documentId, pages: { [Op.ne]: null } },
      order: [
        ['position', 'ASC'],
        ['id', 'ASC'],
      ],
    });

    return selections.map(toView);
  }

  async replaceForDocument(
    caseFileId: number,
    dto: SavePageSelectionsDto,
    user: any,
  ): Promise<{ selections: PageSelectionView[]; progress: ChecklistProgress }> {
    const companyId = requireTenantCompanyId(user);
    const caseFile = await this.caseFilesService.findOwned(
      caseFileId,
      companyId,
    );
    const document = await this.findSourceDocument(caseFile, dto.documentId);
    const selections = dto.selections.map((selection) => ({
      ...selection,
      pages: uniquePages(selection.pages),
    }));
    this.assertValidPages(selections, document);
    await this.assertRequirementsAccept(caseFile, selections);

    const created = await this.sequelize.transaction(async (transaction) => {
      await this.attachmentModel.destroy({
        where: {
          caseFileId,
          documentId: document.id,
          pages: { [Op.ne]: null },
        },
        transaction,
      });
      const rows = await this.attachmentModel.bulkCreate(
        selections.map((selection, index) => ({
          caseFileId,
          requirementId: selection.requirementId,
          documentId: document.id,
          position: 100 + index,
          pages: selection.pages,
          title: selection.title?.trim() || null,
          attachedByUserId: user?.id ?? null,
        })),
        { transaction },
      );
      if (!document.patientId) {
        await document.update(
          { patientId: caseFile.patientId },
          { transaction },
        );
      }

      return rows;
    });

    await this.auditService.log({
      action: AuditAction.ATTACH,
      ...caseFileAuditContext(caseFile),
      companyId,
      userId: user?.id,
      description: `Hojas del documento #${document.id} asociadas a ${selections.length} tipos de documento del expediente #${caseFileId}`,
      payload: {
        operation: 'save_page_selections',
        documentId: document.id,
        selections: selections.map(({ requirementId, pages }) => ({
          requirementId,
          pages,
        })),
      },
    });

    const progress = await this.statusService.refresh(caseFile, user);

    return { selections: created.map(toView), progress };
  }

  /** El lote debe ser de la institución y no pertenecer a otro paciente. */
  private async findSourceDocument(
    caseFile: CaseFile,
    documentId: number,
  ): Promise<Document> {
    const document = await this.documentModel.findOne({
      where: { id: documentId, companyId: caseFile.companyId },
      attributes: ['id', 'patientId', 'pageCount', 'discardedPages'],
    });
    if (!document)
      throw new NotFoundException('Documento no encontrado o no autorizado');
    if (document.patientId && document.patientId !== caseFile.patientId) {
      throw new ConflictException(
        'El documento está asociado a otro paciente: no se puede usar en este expediente',
      );
    }

    return document;
  }

  private assertValidPages(
    selections: SavePageSelectionsDto['selections'],
    { pageCount, discardedPages }: Document,
  ): void {
    const outOfRange = findPageOutOfRange(selections, pageCount);
    if (outOfRange !== undefined) {
      throw new BadRequestException(
        `La hoja ${outOfRange} no existe: el PDF tiene ${pageCount} hojas`,
      );
    }
    const shared = findSharedPage(selections);
    if (shared !== undefined) {
      throw new BadRequestException(
        `La hoja ${shared} está asociada a más de un tipo de documento`,
      );
    }
    const discarded = findDiscardedPage(selections, discardedPages);
    if (discarded !== undefined) {
      throw new BadRequestException(
        `La hoja ${discarded} está descartada: restaurala antes de asociarla`,
      );
    }
  }

  /**
   * Los requisitos deben ser de la prestación del expediente; si uno admite un solo documento
   * y ya tiene un documento completo adjunto, no se le pueden sumar hojas.
   */
  private async assertRequirementsAccept(
    caseFile: CaseFile,
    selections: SavePageSelectionsDto['selections'],
  ): Promise<void> {
    const requirementIds = [
      ...new Set(selections.map((selection) => selection.requirementId)),
    ];
    if (!requirementIds.length) return;

    const requirements = await this.requirementModel.findAll({
      where: { id: requirementIds, benefitTypeId: caseFile.benefitTypeId },
      attributes: ['id', 'allowMultiple'],
    });
    if (requirements.length !== requirementIds.length) {
      throw new BadRequestException(
        'Uno o más tipos de documento no corresponden a la prestación del expediente',
      );
    }

    const singleIds = requirements
      .filter((requirement) => !requirement.allowMultiple)
      .map((requirement) => requirement.id);
    if (!singleIds.length) return;

    const occupied = await this.attachmentModel.count({
      where: { caseFileId: caseFile.id, requirementId: singleIds, pages: null },
    });
    if (occupied) {
      throw new ConflictException(
        'Un tipo de documento que admite un solo archivo ya tiene un documento cargado. Quitalo del expediente para asociarle hojas.',
      );
    }
  }
}
