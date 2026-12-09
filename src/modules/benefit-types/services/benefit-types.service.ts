import {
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
import { CreateBenefitTypeDto } from '../dto/create-benefit-type.dto';
import { UpdateBenefitTypeDto } from '../dto/update-benefit-type.dto';
import {
  escapeLikePattern,
  rethrowCatalogConstraintError,
} from '../helpers/catalog-constraint.errors';
import { BenefitTypeRequirement } from '../models/benefit-type-requirement.model';
import { BenefitType } from '../models/benefit-type.model';
import { ClinicalDocumentType } from '../models/clinical-document-type.model';
import { BenefitTypeRequirementsService } from './benefit-type-requirements.service';
import { ClinicalDocumentTypesService } from './clinical-document-types.service';

const AUDIT_ENTITY = 'BenefitType';
const IN_USE_MESSAGE =
  'El tipo de prestación tiene expedientes asociados. Desactivalo en lugar de eliminarlo.';

const REQUIREMENTS_INCLUDE = {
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
      attributes: ['id', 'name', 'isActive'],
    },
  ],
};

const REQUIREMENTS_ORDER: any = [
  [{ model: BenefitTypeRequirement, as: 'requirements' }, 'position', 'ASC'],
];

/** Tipos de prestación (ej: "Internación quirúrgica") con su checklist ordenado de documentos requeridos. */
@Injectable()
export class BenefitTypesService {
  constructor(
    @InjectModel(BenefitType)
    private readonly benefitTypeModel: typeof BenefitType,
    private readonly requirementsService: BenefitTypeRequirementsService,
    private readonly documentTypesService: ClinicalDocumentTypesService,
    private readonly auditService: AuditService,
    private readonly sequelize: Sequelize,
  ) {}

  findAll(user: any, includeInactive = true): Promise<BenefitType[]> {
    const companyId = requireTenantCompanyId(user);

    return this.benefitTypeModel.findAll({
      where: { companyId, ...(includeInactive ? {} : { isActive: true }) },
      attributes: [
        'id',
        'name',
        'description',
        'healthInsurer',
        'outputMode',
        'isActive',
        'updatedAt',
      ],
      include: [REQUIREMENTS_INCLUDE],
      order: [['name', 'ASC'], ...REQUIREMENTS_ORDER],
    });
  }

  findById(id: number, user: any): Promise<BenefitType> {
    return this.findOwnedWithRequirements(id, requireTenantCompanyId(user));
  }

  async create(dto: CreateBenefitTypeDto, user: any): Promise<BenefitType> {
    const companyId = requireTenantCompanyId(user);
    const name = dto.name.trim();
    await this.assertUniqueName(companyId, name);
    await this.documentTypesService.assertOwnedIds(
      dto.requirements.map((item) => item.documentTypeId),
      companyId,
    );

    const benefitType = await this.sequelize.transaction(
      async (transaction) => {
        const created = await this.benefitTypeModel.create(
          {
            companyId,
            name,
            description: dto.description?.trim() || null,
            healthInsurer: dto.healthInsurer?.trim() || null,
            outputMode: dto.outputMode,
            isActive: dto.isActive ?? true,
          },
          { transaction },
        );
        await this.requirementsService.sync(
          created.id,
          dto.requirements,
          transaction,
        );

        return created;
      },
    );

    await this.auditService.log({
      action: AuditAction.CREATE,
      entity: AUDIT_ENTITY,
      entityId: benefitType.id,
      companyId,
      userId: user?.id,
      payload: { name, requirements: dto.requirements.length },
    });

    return this.findOwnedWithRequirements(benefitType.id, companyId);
  }

  async update(
    id: number,
    dto: UpdateBenefitTypeDto,
    user: any,
  ): Promise<BenefitType> {
    const companyId = requireTenantCompanyId(user);
    const benefitType = await this.findOwned(id, companyId);
    if (dto.name !== undefined)
      await this.assertUniqueName(companyId, dto.name.trim(), id);
    if (dto.requirements) {
      await this.documentTypesService.assertOwnedIds(
        dto.requirements.map((item) => item.documentTypeId),
        companyId,
      );
    }

    const { requirements, ...fields } = dto;
    const changes = {
      ...fields,
      ...(fields.name !== undefined ? { name: fields.name.trim() } : {}),
      ...(fields.description !== undefined
        ? { description: fields.description?.trim() || null }
        : {}),
      ...(fields.healthInsurer !== undefined
        ? { healthInsurer: fields.healthInsurer?.trim() || null }
        : {}),
    };

    await this.sequelize.transaction(async (transaction) => {
      await benefitType.update(changes, { transaction });
      if (requirements)
        await this.requirementsService.sync(id, requirements, transaction);
    });

    await this.auditService.log({
      action: AuditAction.UPDATE,
      entity: AUDIT_ENTITY,
      entityId: id,
      companyId,
      userId: user?.id,
      payload: {
        changedFields: Object.keys(dto),
        requirements: requirements?.length,
      },
    });

    return this.findOwnedWithRequirements(id, companyId);
  }

  async remove(id: number, user: any): Promise<{ success: boolean }> {
    const companyId = requireTenantCompanyId(user);
    const benefitType = await this.findOwned(id, companyId);
    const name = benefitType.name;

    try {
      await benefitType.destroy();
    } catch (error) {
      rethrowCatalogConstraintError(error, IN_USE_MESSAGE);
    }

    await this.auditService.log({
      action: AuditAction.DELETE,
      entity: AUDIT_ENTITY,
      entityId: id,
      companyId,
      userId: user?.id,
      payload: { name },
    });

    return { success: true };
  }

  private async findOwned(id: number, companyId: number): Promise<BenefitType> {
    const benefitType = await this.benefitTypeModel.findOne({
      where: { id, companyId },
    });
    if (!benefitType)
      throw new NotFoundException(
        'Tipo de prestación no encontrado o no autorizado',
      );

    return benefitType;
  }

  private async findOwnedWithRequirements(
    id: number,
    companyId: number,
  ): Promise<BenefitType> {
    const benefitType = await this.benefitTypeModel.findOne({
      where: { id, companyId },
      include: [REQUIREMENTS_INCLUDE],
      order: REQUIREMENTS_ORDER,
    });
    if (!benefitType)
      throw new NotFoundException(
        'Tipo de prestación no encontrado o no autorizado',
      );

    return benefitType;
  }

  private async assertUniqueName(
    companyId: number,
    name: string,
    excludeId?: number,
  ): Promise<void> {
    const duplicate = await this.benefitTypeModel.findOne({
      where: {
        companyId,
        name: { [Op.iLike]: escapeLikePattern(name) },
        ...(excludeId ? { id: { [Op.ne]: excludeId } } : {}),
      },
      attributes: ['id'],
    });
    if (duplicate)
      throw new ConflictException(
        'Ya existe un tipo de prestación con ese nombre',
      );
  }
}
