import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { AuditModule } from '../audit/audit.module';
import { BenefitTypesModule } from '../benefit-types/benefit-types.module';
import { Document } from '../documents/document.model';
import { DocumentsModule } from '../documents/documents.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PatientsModule } from '../patients/patients.module';
import { CaseFilesController } from './case-files.controller';
import { CaseFileDocument } from './models/case-file-document.model';
import { CaseFile } from './models/case-file.model';
import { CaseFileDocumentsService } from './services/case-file-documents.service';
import { CaseFileBulkAttachmentService } from './services/case-file-bulk-attachment.service';
import { CaseFileDocumentGenerationService } from './services/case-file-document-generation.service';
import { CaseFilePageSelectionsService } from './services/case-file-page-selections.service';
import { CaseFileStatusService } from './services/case-file-status.service';
import { CaseFileDetailService } from './services/case-file-detail.service';
import { CaseFilesService } from './services/case-files.service';

@Module({
  imports: [
    SequelizeModule.forFeature([CaseFile, CaseFileDocument, Document]),
    BenefitTypesModule,
    PatientsModule,
    DocumentsModule,
    AuditModule,
    NotificationsModule,
  ],
  controllers: [CaseFilesController],
  providers: [
    CaseFilesService,
    CaseFileDocumentsService,
    CaseFileBulkAttachmentService,
    CaseFilePageSelectionsService,
    CaseFileDocumentGenerationService,
    CaseFileStatusService,
    CaseFileDetailService,
  ],
  exports: [SequelizeModule, CaseFilesService],
})
export class CaseFilesModule {}
