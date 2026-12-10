import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { requireTenantCompanyId } from '../../../common/utils/tenant-scope.util';
import { AuditAction } from '../../audit/audit.model';
import { AuditService } from '../../audit/audit.service';
import { BenefitTypeRequirement } from '../../benefit-types/models/benefit-type-requirement.model';
import { BenefitType } from '../../benefit-types/models/benefit-type.model';
import { ClinicalDocumentType } from '../../benefit-types/models/clinical-document-type.model';
import { Document } from '../../documents/document.model';
import { NotificationsService } from '../../notifications/notifications.service';
import { Patient } from '../../patients/patient.model';
import { CreateCaseFileDto } from '../dto/create-case-file.dto';
import { QueryCaseFileDto } from '../dto/query-case-file.dto';
import { UpdateCaseFileDto } from '../dto/update-case-file.dto';
import { calculateChecklistProgress } from '../helpers/case-file-checklist.calculator';
import {
  AttachmentLike,
  buildCaseFileChecklist,
  RequirementLike,
} from '../helpers/case-file-checklist.mapper';
import { buildCaseFileListWhere } from '../helpers/case-file-query.helper';
import { CaseFileDocument } from '../models/case-file-document.model';
import { CaseFile } from '../models/case-file.model';
import { CaseFileStatusService } from './case-file-status.service';

const AUDIT_ENTITY = 'CaseFile';
const PATIENT_ATTRIBUTES = [
  'id',
  'lastName',
  'firstName',
  'documentType',
  'documentNumber',
  'healthInsurer',
  'affiliateNumber',
];
const DOCUMENT_ATTRIBUTES = [
  'id',
  'title',
  'originalName',
  'documentType',
  'pageCount',
  'status',
  'createdAt',
  'signedAt',
  'signatureInfo',
];

/** Forma plana del detalle (con includes) que devuelve `toJSON()`. */
type CaseFileDetailJson = Record<string, unknown> & {
  attachments?: AttachmentLike[];
  benefitType: Record<string, unknown> & { requirements?: RequirementLike[] };
};

const trimOrNull = (value?: string | null) => value?.trim() || null;

/** Expedientes: documentación de un paciente para una prestación, con checklist de requisitos. */
@Injectable()
export class CaseFilesService {
  constructor(
    @InjectModel(CaseFile) private readonly caseFileModel: typeof CaseFile,
    @InjectModel(Patient) private readonly patientModel: typeof Patient,
    @InjectModel(BenefitType)
    private readonly benefitTypeModel: typeof BenefitType,
    @InjectModel(BenefitTypeRequirement)
    private readonly requirementModel: typeof BenefitTypeRequirement,
    @InjectModel(CaseFileDocument)
    private readonly attachmentModel: typeof CaseFileDocument,
    private readonly statusService: CaseFileStatusService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  /** Listado paginado con el avance del checklist de cada expediente (2 consultas extra, sin N+1). */
  async findAll(query: QueryCaseFileDto, user: any) {
    const companyId = requireTenantCompanyId(user);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const { rows, count } = await this.caseFileModel.findAndCountAll({
      where: buildCaseFileListWhere(companyId, query),
      attributes: [
        'id',
        'patientId',
        'benefitTypeId',
        'serviceDateFrom',
        'serviceDateTo',
        'authorizationNumber',
        'status',
        'completedAt',
        'createdAt',
        'updatedAt',
      ],
      include: [
        { model: Patient, as: 'patient', attributes: PATIENT_ATTRIBUTES },
        { model: BenefitType, as: 'benefitType', attributes: ['id', 'name'] },
      ],
      order: [['updatedAt', 'DESC']],
      limit,
      offset: (page - 1) * limit,
    });

    const [requirements, attachments] = await Promise.all([
      this.requirementModel.findAll({
        where: {
          benefitTypeId: [...new Set(rows.map((row) => row.benefitTypeId))],
        },
        attributes: ['id', 'benefitTypeId', 'position', 'isRequired'],
      }),
      this.attachmentModel.findAll({
        where: { caseFileId: rows.map((row) => row.id) },
        attributes: ['caseFileId', 'requirementId'],
      }),
    ]);

    const data = rows.map((row) => ({
      ...row.toJSON(),
      progress: calculateChecklistProgress(
        requirements.filter(
          (requirement) => requirement.benefitTypeId === row.benefitTypeId,
        ),
        attachments.filter((attachment) => attachment.caseFileId === row.id),
      ),
    }));

    return { data, total: count, page, limit };
  }

  /** Detalle con checklist. Recalcula el estado (por si cambió la configuración) y audita la consulta. */
  async findById(id: number, user: any) {
    const companyId = requireTenantCompanyId(user);
    await this.statusService.refresh(await this.findOwned(id, companyId), user);

    const caseFile = await this.caseFileModel.findOne({
      where: { id, companyId },
      include: [
        { model: Patient, as: 'patient', attributes: PATIENT_ATTRIBUTES },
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
              attributes: DOCUMENT_ATTRIBUTES,
            },
          ],
        },
      ],
    });
    if (!caseFile)
      throw new NotFoundException('Expediente no encontrado o no autorizado');

    await this.auditService.log({
      action: AuditAction.READ,
      entity: AUDIT_ENTITY,
      entityId: id,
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

  async create(dto: CreateCaseFileDto, user: any) {
    const companyId = requireTenantCompanyId(user);
    await this.assertActivePatient(dto.patientId, companyId);
    await this.assertActiveBenefitType(dto.benefitTypeId, companyId);

    const caseFile = await this.caseFileModel.create({
      companyId,
      patientId: dto.patientId,
      benefitTypeId: dto.benefitTypeId,
      serviceDateFrom: dto.serviceDateFrom || null,
      serviceDateTo: dto.serviceDateTo || null,
      authorizationNumber: trimOrNull(dto.authorizationNumber),
      notes: trimOrNull(dto.notes),
      createdByUserId: user?.id ?? null,
      updatedByUserId: user?.id ?? null,
    });

    await this.auditService.log({
      action: AuditAction.CREATE,
      entity: AUDIT_ENTITY,
      entityId: caseFile.id,
      companyId,
      userId: user?.id,
      payload: {
        caseFileId: caseFile.id,
        patientId: dto.patientId,
        benefitTypeId: dto.benefitTypeId,
      },
    });

    return caseFile;
  }

  async update(id: number, dto: UpdateCaseFileDto, user: any) {
    const companyId = requireTenantCompanyId(user);
    const caseFile = await this.findOwned(id, companyId);
    const changes: Record<string, unknown> = {};
    if (dto.serviceDateFrom !== undefined)
      changes.serviceDateFrom = dto.serviceDateFrom || null;
    if (dto.serviceDateTo !== undefined)
      changes.serviceDateTo = dto.serviceDateTo || null;
    if (dto.authorizationNumber !== undefined)
      changes.authorizationNumber = trimOrNull(dto.authorizationNumber);
    if (dto.notes !== undefined) changes.notes = trimOrNull(dto.notes);

    await caseFile.update({ ...changes, updatedByUserId: user?.id ?? null });

    await this.auditService.log({
      action: AuditAction.UPDATE,
      entity: AUDIT_ENTITY,
      entityId: id,
      companyId,
      userId: user?.id,
      payload: { caseFileId: id, changedFields: Object.keys(changes) },
    });

    return caseFile;
  }

  /** Elimina el expediente y sus vínculos; los documentos originales se conservan. */
  async remove(id: number, user: any): Promise<{ success: boolean }> {
    const companyId = requireTenantCompanyId(user);
    const caseFile = await this.findOwned(id, companyId);
    await caseFile.destroy();

    await this.auditService.log({
      action: AuditAction.DELETE,
      entity: AUDIT_ENTITY,
      entityId: id,
      companyId,
      userId: user?.id,
      payload: {
        caseFileId: id,
        patientId: caseFile.patientId,
        benefitTypeId: caseFile.benefitTypeId,
      },
    });

    await this.notificationsService.dispatch({
      type: 'case_file.deleted',
      title: '🗑️ Expediente eliminado',
      body: `Se eliminó el expediente #${id}`,
      companyId,
      actorUser: user?.id ? { id: user.id } : null,
      extraData: { caseFileId: id, link: '/case-files' },
    });

    return { success: true };
  }

  async findOwned(id: number, companyId: number): Promise<CaseFile> {
    const caseFile = await this.caseFileModel.findOne({
      where: { id, companyId },
    });
    if (!caseFile)
      throw new NotFoundException('Expediente no encontrado o no autorizado');

    return caseFile;
  }

  private async assertActivePatient(
    patientId: number,
    companyId: number,
  ): Promise<void> {
    const patient = await this.patientModel.findOne({
      where: { id: patientId, companyId },
      attributes: ['id', 'isActive'],
    });
    if (!patient)
      throw new NotFoundException('Paciente no encontrado o no autorizado');
    if (!patient.isActive)
      throw new BadRequestException('El paciente está inactivo');
  }

  private async assertActiveBenefitType(
    benefitTypeId: number,
    companyId: number,
  ): Promise<void> {
    const benefitType = await this.benefitTypeModel.findOne({
      where: { id: benefitTypeId, companyId },
      attributes: ['id', 'isActive'],
    });
    if (!benefitType)
      throw new NotFoundException(
        'Tipo de prestación no encontrado o no autorizado',
      );
    if (!benefitType.isActive)
      throw new BadRequestException('El tipo de prestación está inactivo');
  }
}
