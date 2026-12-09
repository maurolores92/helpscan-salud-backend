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
import { CreateClinicalDocumentTypeDto } from '../dto/create-clinical-document-type.dto';
import { UpdateClinicalDocumentTypeDto } from '../dto/update-clinical-document-type.dto';
import {
  escapeLikePattern,
  rethrowCatalogConstraintError,
} from '../helpers/catalog-constraint.errors';
import { ClinicalDocumentType } from '../models/clinical-document-type.model';

const AUDIT_ENTITY = 'ClinicalDocumentType';
const IN_USE_MESSAGE =
  'El tipo de documento está en uso por un tipo de prestación o expediente. Desactivalo en lugar de eliminarlo.';

/** Catálogo de tipos de documento de la institución (aislado por `companyId`). */
@Injectable()
export class ClinicalDocumentTypesService {
  constructor(
    @InjectModel(ClinicalDocumentType)
    private readonly documentTypeModel: typeof ClinicalDocumentType,
    private readonly auditService: AuditService,
  ) {}

  findAll(user: any, includeInactive = true): Promise<ClinicalDocumentType[]> {
    const companyId = requireTenantCompanyId(user);

    return this.documentTypeModel.findAll({
      where: { companyId, ...(includeInactive ? {} : { isActive: true }) },
      attributes: [
        'id',
        'name',
        'description',
        'isActive',
        'createdAt',
        'updatedAt',
      ],
      order: [['name', 'ASC']],
    });
  }

  async create(
    dto: CreateClinicalDocumentTypeDto,
    user: any,
  ): Promise<ClinicalDocumentType> {
    const companyId = requireTenantCompanyId(user);
    const name = dto.name.trim();
    await this.assertUniqueName(companyId, name);

    const documentType = await this.documentTypeModel.create({
      companyId,
      name,
      description: dto.description?.trim() || null,
      isActive: dto.isActive ?? true,
    });

    await this.auditService.log({
      action: AuditAction.CREATE,
      entity: AUDIT_ENTITY,
      entityId: documentType.id,
      companyId,
      userId: user?.id,
      payload: { name },
    });

    return documentType;
  }

  async update(
    id: number,
    dto: UpdateClinicalDocumentTypeDto,
    user: any,
  ): Promise<ClinicalDocumentType> {
    const companyId = requireTenantCompanyId(user);
    const documentType = await this.findOwned(id, companyId);
    const changes: Partial<ClinicalDocumentType> = {};

    if (dto.name !== undefined) {
      changes.name = dto.name.trim();
      await this.assertUniqueName(companyId, changes.name, id);
    }
    if (dto.description !== undefined)
      changes.description = dto.description?.trim() || null;
    if (dto.isActive !== undefined) changes.isActive = dto.isActive;

    await documentType.update(changes);

    await this.auditService.log({
      action: AuditAction.UPDATE,
      entity: AUDIT_ENTITY,
      entityId: id,
      companyId,
      userId: user?.id,
      payload: { changedFields: Object.keys(changes) },
    });

    return documentType;
  }

  async remove(id: number, user: any): Promise<{ success: boolean }> {
    const companyId = requireTenantCompanyId(user);
    const documentType = await this.findOwned(id, companyId);
    const name = documentType.name;

    try {
      await documentType.destroy();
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

  /** Verifica que todos los ids pertenezcan a la institución. */
  async assertOwnedIds(ids: number[], companyId: number): Promise<void> {
    const uniqueIds = [...new Set(ids)];
    if (!uniqueIds.length) return;

    const count = await this.documentTypeModel.count({
      where: { id: uniqueIds, companyId },
    });
    if (count !== uniqueIds.length)
      throw new NotFoundException(
        'Uno o más tipos de documento no existen o no están autorizados',
      );
  }

  private async findOwned(
    id: number,
    companyId: number,
  ): Promise<ClinicalDocumentType> {
    const documentType = await this.documentTypeModel.findOne({
      where: { id, companyId },
    });
    if (!documentType)
      throw new NotFoundException(
        'Tipo de documento no encontrado o no autorizado',
      );

    return documentType;
  }

  private async assertUniqueName(
    companyId: number,
    name: string,
    excludeId?: number,
  ): Promise<void> {
    const duplicate = await this.documentTypeModel.findOne({
      where: {
        companyId,
        name: { [Op.iLike]: escapeLikePattern(name) },
        ...(excludeId ? { id: { [Op.ne]: excludeId } } : {}),
      },
      attributes: ['id'],
    });
    if (duplicate)
      throw new ConflictException(
        'Ya existe un tipo de documento con ese nombre',
      );
  }
}
