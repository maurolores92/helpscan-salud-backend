import { BadRequestException, ConflictException } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import { Test, TestingModule } from '@nestjs/testing';
import { ForeignKeyConstraintError } from 'sequelize';
import { BenefitTypeRequirement } from '../models/benefit-type-requirement.model';
import { BenefitTypeRequirementsService } from './benefit-type-requirements.service';

const transaction: any = { id: 'tx' };

const buildRequirement = (data: Record<string, any>) => ({
  ...data,
  update: jest.fn().mockResolvedValue(undefined),
  destroy: jest.fn().mockResolvedValue(undefined),
});

describe('BenefitTypeRequirementsService', () => {
  let service: BenefitTypeRequirementsService;
  let requirementModel: { findAll: jest.Mock; create: jest.Mock };

  beforeEach(async () => {
    requirementModel = {
      findAll: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BenefitTypeRequirementsService,
        {
          provide: getModelToken(BenefitTypeRequirement),
          useValue: requirementModel,
        },
      ],
    }).compile();

    service = module.get(BenefitTypeRequirementsService);
  });

  it('debe actualizar, crear y eliminar requisitos respetando el orden recibido', async () => {
    const kept = buildRequirement({ id: 1 });
    const removed = buildRequirement({ id: 2 });
    requirementModel.findAll.mockResolvedValue([kept, removed]);

    await service.sync(
      8,
      [
        { documentTypeId: 30 },
        { id: 1, documentTypeId: 20, allowMultiple: true },
      ],
      transaction,
    );

    expect(requirementModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        benefitTypeId: 8,
        documentTypeId: 30,
        position: 1,
        isRequired: true,
      }),
      { transaction },
    );
    expect(kept.update).toHaveBeenCalledWith(
      expect.objectContaining({
        documentTypeId: 20,
        position: 2,
        allowMultiple: true,
      }),
      { transaction },
    );
    expect(removed.destroy).toHaveBeenCalledWith({ transaction });
  });

  it('debe rechazar ids de requisitos que no pertenecen al tipo de prestación', async () => {
    requirementModel.findAll.mockResolvedValue([buildRequirement({ id: 1 })]);

    const attempt = service.sync(
      8,
      [{ id: 55, documentTypeId: 20 }],
      transaction,
    );

    await expect(attempt).rejects.toBeInstanceOf(BadRequestException);
  });

  it('debe impedir quitar un requisito con documentos cargados en expedientes', async () => {
    const inUse = buildRequirement({ id: 3 });
    inUse.destroy.mockRejectedValue(new ForeignKeyConstraintError({}));
    requirementModel.findAll.mockResolvedValue([inUse]);

    const attempt = service.sync(8, [], transaction);

    await expect(attempt).rejects.toBeInstanceOf(ConflictException);
  });
});
