import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { requireTenantCompanyId } from '../../../common/utils/tenant-scope.util';
import { AuditAction } from '../../audit/audit.model';
import { AuditService } from '../../audit/audit.service';
import { BenefitTypeRequirement } from '../../benefit-types/models/benefit-type-requirement.model';
import { BenefitType } from '../../benefit-types/models/benefit-type.model';
import { ClinicalDocumentType } from '../../benefit-types/models/clinical-document-type.model';
import { Document } from '../../documents/document.model';
import { Patient } from '../../patients/patient.model';
import {
  CASE_FILE_DOCUMENT_ATTRIBUTES,
  CASE_FILE_PATIENT_ATTRIBUTES,
  CaseFileDetailJson,
} from '../helpers/case-file-attributes';
import { caseFileAuditContext } from '../helpers/case-file-audit-context';
import { buildCaseFileChecklist } from '../helpers/case-file-checklist.mapper';
import { CaseFileDocument } from '../models/case-file-document.model';
import { CaseFile } from '../models/case-file.model';
import { CaseFileStatusService } from './case-file-status.service';

/** Detalle de un expediente con su checklist de requisitos y documentos adjuntos. */
@Injectable()
export class CaseFileDetailService {
  constructor(
    @InjectModel(CaseFile) private readonly caseFileModel: typeof CaseFile,
    private readonly statusService: CaseFileStatusService,
    private readonly auditService: AuditService,
  ) {}

  /** Detalle con checklist. Recalcula el estado (por si cambió la configuración) y audita la consulta. */
  async findById(id: number, user: any) {
    const companyId = requireTenantCompanyId(user);
    const owned = await this.caseFileModel.findOne({
      where: { id, companyId },
    });
    if (!owned)
      throw new NotFoundException('Expediente no encontrado o no autorizado');
    await this.statusService.refresh(owned, user);

    const caseFile = await this.caseFileModel.findOne({
      where: { id, companyId },
      include: [
        {
          model: Patient,
          as: 'patient',
          attributes: CASE_FILE_PATIENT_ATTRIBUTES,
        },
        {
          model: BenefitType,
          as: 'benefitType',
          attributes: ['id', 'name', 'healthInsurer', 'outputMode'],
          include: [
            {
              model: BenefitTypeRequirement,
              as: 'requirements',
              attributes: [
                'id',
                'documentTypeId',
                'position',
                'isRequired',
                'allowMultiple',
                'notes',
              ],
              include: [
                {
                  model: ClinicalDocumentType,
                  as: 'documentType',
                  attributes: ['id', 'name'],
                },
              ],
            },
          ],
        },
        {
          model: CaseFileDocument,
          as: 'attachments',
          attributes: [
            'id',
            'requirementId',
            'position',
            'pageFrom',
            'pageTo',
            'pages',
            'title',
            'createdAt',
          ],
          include: [
            {
              model: Document,
              as: 'document',
              attributes: CASE_FILE_DOCUMENT_ATTRIBUTES,
            },
          ],
        },
      ],
    });
    if (!caseFile)
      throw new NotFoundException('Expediente no encontrado o no autorizado');

    await this.auditService.log({
      action: AuditAction.READ,
      ...caseFileAuditContext(caseFile),
      companyId,
      userId: user?.id,
      description: `Consulta del expediente #${id}`,
    });

    const { attachments, benefitType, ...rest } =
      caseFile.toJSON<CaseFileDetailJson>();
    const { requirements, ...benefitTypeInfo } = benefitType;

    return {
      ...rest,
      benefitType: benefitTypeInfo,
      ...buildCaseFileChecklist(requirements ?? [], attachments ?? []),
    };
  }
}
