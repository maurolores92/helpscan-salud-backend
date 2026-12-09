import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { AuditModule } from '../audit/audit.module';
import { BenefitTypesController } from './controllers/benefit-types.controller';
import { ClinicalDocumentTypesController } from './controllers/clinical-document-types.controller';
import { BenefitTypeRequirement } from './models/benefit-type-requirement.model';
import { BenefitType } from './models/benefit-type.model';
import { ClinicalDocumentType } from './models/clinical-document-type.model';
import { BenefitCatalogSeedService } from './services/benefit-catalog-seed.service';
import { BenefitTypeRequirementsService } from './services/benefit-type-requirements.service';
import { BenefitTypesService } from './services/benefit-types.service';
import { ClinicalDocumentTypesService } from './services/clinical-document-types.service';

/**
 * Configuración de expedientes: tipos de documento y tipos de prestación.
 * Son datos de catálogo, por lo que no generan notificaciones (solo auditoría).
 */
@Module({
  imports: [
    SequelizeModule.forFeature([
      ClinicalDocumentType,
      BenefitType,
      BenefitTypeRequirement,
    ]),
    AuditModule,
  ],
  controllers: [ClinicalDocumentTypesController, BenefitTypesController],
  providers: [
    ClinicalDocumentTypesService,
    BenefitTypesService,
    BenefitTypeRequirementsService,
    BenefitCatalogSeedService,
  ],
  exports: [SequelizeModule, BenefitTypesService],
})
export class BenefitTypesModule {}
