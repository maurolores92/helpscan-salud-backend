import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Transaction } from 'sequelize';
import { BenefitTypeRequirementDto } from '../dto/benefit-type-requirement.dto';
import { rethrowCatalogConstraintError } from '../helpers/catalog-constraint.errors';
import { BenefitTypeRequirement } from '../models/benefit-type-requirement.model';

const IN_USE_MESSAGE =
  'No se puede quitar un requisito que ya tiene documentos cargados en expedientes.';

const toRequirementValues = (
  item: BenefitTypeRequirementDto,
  index: number,
) => ({
  documentTypeId: item.documentTypeId,
  position: index + 1,
  isRequired: item.isRequired ?? true,
  allowMultiple: item.allowMultiple ?? false,
  notes: item.notes?.trim() || null,
});

/**
 * Sincroniza la lista ordenada de requisitos de un tipo de prestación:
 * actualiza los que traen `id`, crea los nuevos y elimina los ausentes. El orden del array define `position`.
 */
@Injectable()
export class BenefitTypeRequirementsService {
  constructor(
    @InjectModel(BenefitTypeRequirement)
    private readonly requirementModel: typeof BenefitTypeRequirement,
  ) {}

  async sync(
    benefitTypeId: number,
    items: BenefitTypeRequirementDto[],
    transaction: Transaction,
  ): Promise<void> {
    const existing = await this.requirementModel.findAll({
      where: { benefitTypeId },
      transaction,
    });
    const existingById = new Map(
      existing.map((requirement) => [requirement.id, requirement]),
    );
    const keptIds = new Set(
      items.filter((item) => item.id).map((item) => item.id as number),
    );

    const unknownId = [...keptIds].find((id) => !existingById.has(id));
    if (unknownId)
      throw new BadRequestException(
        `El requisito ${unknownId} no pertenece a este tipo de prestación`,
      );

    const removed = existing.filter(
      (requirement) => !keptIds.has(requirement.id),
    );
    try {
      for (const requirement of removed)
        await requirement.destroy({ transaction });
    } catch (error) {
      rethrowCatalogConstraintError(error, IN_USE_MESSAGE);
    }

    for (const [index, item] of items.entries()) {
      const values = toRequirementValues(item, index);
      const current = item.id ? existingById.get(item.id) : undefined;
      if (current) {
        await current.update(values, { transaction });
        continue;
      }
      await this.requirementModel.create(
        { ...values, benefitTypeId },
        { transaction },
      );
    }
  }
}
