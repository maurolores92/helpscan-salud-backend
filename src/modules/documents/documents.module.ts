import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { Document } from './document.model';
import { Company } from '../companies/company.model';
import { ClinicalDocumentType } from '../benefit-types/models/clinical-document-type.model';
import { Patient } from '../patients/patient.model';
import { CaseFile } from '../case-files/models/case-file.model';
import { CaseFileDocument } from '../case-files/models/case-file-document.model';
import { DocumentPatientAssignmentService } from './services/document-patient-assignment.service';
import { DocumentPatientMatcherService } from './services/document-patient-matcher.service';
import { DocumentPatientSuggestionService } from './services/document-patient-suggestion.service';
import { DocumentProcessingReporterService } from './services/document-processing-reporter.service';
import { PatientsModule } from '../patients/patients.module';
import { DocumentToolsController } from './document-tools.controller';
import { DocumentBundleService } from './services/document-bundle.service';
import { DocumentBatchPatientDetectorService } from './services/document-batch-patient-detector.service';
import { DocumentPageDiscardService } from './services/document-page-discard.service';
import { PdfEditingLoaderService } from './services/pdf-editing-loader.service';
import { PdfUnlockClient } from './services/pdf-unlock.client';
import { DocumentDerivedStorageService } from './services/document-derived-storage.service';
import { DocumentSplitSuggestionService } from './services/document-split-suggestion.service';
import { DocumentSplitService } from './services/document-split.service';
import { SignedPagesCarryOverService } from './services/signed-pages-carry-over.service';
import { PdfSealModule } from '../pdf-seal/pdf-seal.module';
import { FtpDevice } from '../ftp-devices/ftp-device.model';
import { DocumentsService } from './documents.service';
import { DocumentsController } from './documents.controller';
import { DocumentAiExtractorService } from './services/document-ai-extractor.service';
import { DocumentIngestionService } from './services/document-ingestion.service';
import { DocumentProcessingQueueService } from './services/document-processing-queue.service';
import { DocumentQueryService } from './services/document-query.service';
import { DocumentReviewService } from './services/document-review.service';
import { DocumentUploadQueueService } from './services/document-upload-queue.service';
import { GeminiDocumentClient } from './services/gemini-document.client';
import { OcrServiceClient } from './services/ocr-service.client';
import { TenantInboxWatcherService } from './services/tenant-inbox-watcher.service';
import { AuditModule } from '../audit/audit.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PlansModule } from '../plans/plans.module';

@Module({
  imports: [
    SequelizeModule.forFeature([
      Document,
      Company,
      FtpDevice,
      Patient,
      ClinicalDocumentType,
      CaseFile,
      CaseFileDocument,
    ]),
    AuditModule,
    NotificationsModule,
    PlansModule,
    PatientsModule,
    PdfSealModule,
  ],
  controllers: [DocumentsController, DocumentToolsController],
  providers: [
    OcrServiceClient,
    GeminiDocumentClient,
    DocumentAiExtractorService,
    DocumentBatchPatientDetectorService,
    DocumentProcessingQueueService,
    DocumentUploadQueueService,
    DocumentIngestionService,
    DocumentQueryService,
    DocumentReviewService,
    TenantInboxWatcherService,
    DocumentsService,
    DocumentDerivedStorageService,
    DocumentPageDiscardService,
    PdfUnlockClient,
    PdfEditingLoaderService,
    DocumentSplitService,
    SignedPagesCarryOverService,
    DocumentSplitSuggestionService,
    DocumentPatientAssignmentService,
    DocumentPatientMatcherService,
    DocumentPatientSuggestionService,
    DocumentProcessingReporterService,
    DocumentBundleService,
  ],
  exports: [
    DocumentsService,
    SignedPagesCarryOverService,
    DocumentDerivedStorageService,
    PdfEditingLoaderService,
    TenantInboxWatcherService,
    DocumentProcessingQueueService,
    DocumentUploadQueueService,
    SequelizeModule,
  ],
})
export class DocumentsModule {}
