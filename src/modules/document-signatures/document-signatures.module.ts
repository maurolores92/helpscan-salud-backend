import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { AuditModule } from '../audit/audit.module';
import { CaseFileDocument } from '../case-files/models/case-file-document.model';
import { Document } from '../documents/document.model';
import { DocumentsModule } from '../documents/documents.module';
import { PdfSealModule } from '../pdf-seal/pdf-seal.module';
import { Users } from '../users/users.model';
import { UsersModule } from '../users/users.module';
import { DocumentSignaturesController } from './document-signatures.controller';
import { DocumentSigningService } from './services/document-signing.service';
import { SignedDocumentWriterService } from './services/signed-document-writer.service';

/** Firma electrónica de documentos: estampa la firma del usuario y sella el PDF. */
@Module({
  imports: [
    SequelizeModule.forFeature([Document, CaseFileDocument, Users]),
    AuditModule,
    DocumentsModule,
    PdfSealModule,
    UsersModule,
  ],
  controllers: [DocumentSignaturesController],
  providers: [DocumentSigningService, SignedDocumentWriterService],
})
export class DocumentSignaturesModule {}
