import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Sequelize } from 'sequelize-typescript';
import { requireTenantCompanyId } from '../../../common/utils/tenant-scope.util';
import { AuditAction } from '../../audit/audit.model';
import { AuditService } from '../../audit/audit.service';
import {
  DEFAULT_BENEFIT_TYPES,
  DEFAULT_DOCUMENT_TYPES,
} from '../data/default-benefit-catalog.data';
import { BenefitTypeRequirement } from '../models/benefit-type-requirement.model';
import { BenefitType } from '../models/benefit-type.model';
import { ClinicalDocumentType } from '../models/clinical-document-type.model';

export interface CatalogSeedResult {
  documentTypesCreated: number;
  benefitTypesCreated: number;
}

const DEFAULT_HEALTH_INSURER = 'IOMA';
const normalizeName = (name: string) => name.trim().toLowerCase();

/**
 * Carga el catálogo sugerido (tipos de documento + tipos de prestación IOMA) en la institución.
 * Es idempotente: no duplica ni pisa registros existentes con el mismo nombre.
 */
@Injectable()
export class BenefitCatalogSeedService {
  constructor(
    @InjectModel(ClinicalDocumentType)
    private readonly documentTypeModel: typeof ClinicalDocumentType,
    @InjectModel(BenefitType)
    private readonly benefitTypeModel: typeof BenefitType,
    @InjectModel(BenefitTypeRequirement)
    private readonly requirementModel: typeof BenefitTypeRequirement,
    private readonly auditService: AuditService,
    private readonly sequelize: Sequelize,
  ) {}

  async seedDefaults(user: any): Promise<CatalogSeedResult> {
    const companyId = requireTenantCompanyId(user);

    const result = await this.sequelize.transaction(async (transaction) => {
      const existingDocTypes = await this.documentTypeModel.findAll({
        where: { companyId },
        attributes: ['id', 'name'],
        transaction,
      });
      const docTypeIdByName = new Map(
        existingDocTypes.map((type) => [normalizeName(type.name), type.id]),
      );
      const docTypeIdByKey = new Map<string, number>();
      let documentTypesCreated = 0;

      for (const def of DEFAULT_DOCUMENT_TYPES) {
        let id = docTypeIdByName.get(normalizeName(def.name));
        if (!id) {
          const created = await this.documentTypeModel.create(
            { companyId, name: def.name, description: def.description },
            { transaction },
          );
          id = created.id;
          documentTypesCreated++;
        }
        docTypeIdByKey.set(def.key, id);
      }

      const existingBenefits = await this.benefitTypeModel.findAll({
        where: { companyId },
        attributes: ['name'],
        transaction,
      });
      const existingBenefitNames = new Set(
        existingBenefits.map((type) => normalizeName(type.name)),
      );
      let benefitTypesCreated = 0;

      for (const def of DEFAULT_BENEFIT_TYPES) {
        if (existingBenefitNames.has(normalizeName(def.name))) continue;

        const benefitType = await this.benefitTypeModel.create(
          {
            companyId,
            name: def.name,
            description: def.description,
            healthInsurer: DEFAULT_HEALTH_INSURER,
            outputMode: def.outputMode,
          },
          { transaction },
        );
        await this.requirementModel.bulkCreate(
          def.requirements.map((requirement, index) => ({
            benefitTypeId: benefitType.id,
            documentTypeId: docTypeIdByKey.get(
              requirement.documentKey,
            ) as number,
            position: index + 1,
            isRequired: requirement.isRequired ?? true,
            allowMultiple: requirement.allowMultiple ?? false,
          })),
          { transaction },
        );
        benefitTypesCreated++;
      }

      return { documentTypesCreated, benefitTypesCreated };
    });

    await this.auditService.log({
      action: AuditAction.CREATE,
      entity: 'BenefitType',
      companyId,
      userId: user?.id,
      description:
        'Carga del catálogo sugerido de tipos de documento y prestaciones',
      payload: { ...result },
    });

    return result;
  }
}
