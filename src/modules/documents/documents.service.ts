import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { existsSync, unlinkSync } from 'fs';
import { Readable } from 'stream';
import { readDecryptedVaultFile } from '../../common/utils/vault-crypto.util';
import { resolveSafeStorageFilePath } from '../../common/utils/storage-path.util';
import { AuditService } from '../audit/audit.service';
import { AuditAction } from '../audit/audit.model';
import { Document } from './document.model';
import { assertNotSigned } from './helpers/signed-document.guard';
import { QueryDocumentDto } from './dto/query-document.dto';
import { ValidateDocumentDto } from './dto/validate-document.dto';
import { RejectDocumentDto } from './dto/reject-document.dto';
import {
  ChannelIngestParams,
  DocumentIngestionService,
  DocumentUploader,
} from './services/document-ingestion.service';
import { DocumentProcessingQueueService } from './services/document-processing-queue.service';
import { assertValidCompanyScope, DocumentQueryService } from './services/document-query.service';
import { DocumentReviewService } from './services/document-review.service';
import { DocumentUploadQueueService } from './services/document-upload-queue.service';
import { TenantInboxWatcherService } from './services/tenant-inbox-watcher.service';
import { DocumentListScope } from './dto/query-document.dto';

/**
 * Fachada del módulo de documentos: delega ingesta, consultas y revisión en sub-servicios
 * y resuelve las operaciones sobre el archivo físico (lectura y borrado).
 */
@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    @InjectModel(Document)
    private readonly documentModel: typeof Document,
    private readonly auditService: AuditService,
    private readonly ingestionService: DocumentIngestionService,
    private readonly queryService: DocumentQueryService,
    private readonly reviewService: DocumentReviewService,
    private readonly processingQueue: DocumentProcessingQueueService,
    private readonly uploadQueue: DocumentUploadQueueService,
    private readonly inboxWatcherService: TenantInboxWatcherService,
  ) {}

  // ── Ingesta ────────────────────────────────────────────────────────────
  uploadFromApp(file: Express.Multer.File, user: DocumentUploader) {
    return this.ingestionService.uploadFromApp(file, user);
  }

  uploadMultipleFromApp(files: Express.Multer.File[], user: DocumentUploader) {
    return this.ingestionService.uploadMultipleFromApp(files, user);
  }

  ingestPdfFromChannel(params: ChannelIngestParams) {
    return this.ingestionService.ingestPdfFromChannel(params);
  }

  scanFtpFolder(companyId: number, actorUserId?: number) {
    return this.inboxWatcherService.scanTenantInbox(assertValidCompanyScope(companyId), actorUserId);
  }

  getUploadQueueStatus() {
    return this.uploadQueue.getStatus();
  }

  async getCompanyQueueStatus(companyId: number) {
    const snapshot = await this.processingQueue.getCompanyQueueSnapshot(
      assertValidCompanyScope(companyId),
    );
    const uploadStatus = this.uploadQueue.getStatus();
    return {
      ...uploadStatus,
      ...snapshot,
      isProcessing: snapshot.isProcessing || uploadStatus.isProcessing,
    };
  }

  // ── Consultas ──────────────────────────────────────────────────────────
  findAll(companyId: number, query: QueryDocumentDto) {
    return this.queryService.findAll(companyId, query);
  }

  findById(id: number, companyId: number): Promise<Document> {
    return this.queryService.findById(id, companyId);
  }

  getFacets(companyId: number, scope?: DocumentListScope) {
    return this.queryService.getFacets(companyId, scope);
  }

  listUploaders(companyId: number) {
    return this.queryService.listUploaders(companyId);
  }

  // ── Revisión ───────────────────────────────────────────────────────────
  validateDocument(id: number, companyId: number, userId: number, dto: ValidateDocumentDto) {
    return this.reviewService.validate(id, companyId, userId, dto);
  }

  rejectDocument(id: number, companyId: number, userId: number, dto: RejectDocumentDto) {
    return this.reviewService.reject(id, companyId, userId, dto);
  }

  reprocessDocument(id: number, companyId: number, actorUserId?: number) {
    return this.reviewService.reprocess(id, companyId, actorUserId);
  }

  // ── Archivo físico ─────────────────────────────────────────────────────
  async getFileStream(id: number, companyId: number) {
    const doc = await this.findById(id, companyId);
    const fullPath = resolveSafeStorageFilePath(doc.filePath, doc.companyId, doc.fileName);

    if (!existsSync(fullPath)) {
      throw new NotFoundException('El archivo físico no se encuentra en el almacenamiento');
    }

    const plainBuffer = readDecryptedVaultFile(fullPath, doc.companyId);
    return { stream: Readable.from(plainBuffer), plainSize: plainBuffer.length, document: doc };
  }

  async remove(id: number, companyId: number, actorUserId?: number) {
    const doc = await this.findById(id, companyId);
    assertNotSigned([doc]);
    await this.destroyWithFile(doc);

    await this.auditService.log({
      action: AuditAction.DELETE,
      entity: 'Document',
      entityId: id,
      companyId: doc.companyId,
      userId: actorUserId,
      description: `Se eliminó el documento PDF '${doc.originalName}'`,
    });

    return { success: true, message: `Documento '${doc.originalName}' eliminado correctamente` };
  }

  async bulkRemove(ids: number[], companyId: number, actorUserId?: number) {
    const scopedCompanyId = assertValidCompanyScope(companyId);
    if (!ids || ids.length === 0) {
      return { success: true, count: 0, message: 'No se enviaron documentos para eliminar' };
    }

    const docs = await this.documentModel.findAll({
      where: { id: ids, companyId: scopedCompanyId },
    });
    assertNotSigned(docs);

    for (const doc of docs) {
      await this.destroyWithFile(doc);
    }

    if (docs.length > 0) {
      const names = docs.slice(0, 5).map((doc) => doc.originalName);
      const extra = docs.length > 5 ? ` y ${docs.length - 5} más` : '';
      await this.auditService.log({
        action: AuditAction.DELETE,
        entity: 'Document',
        entityId: ids[0],
        companyId: scopedCompanyId,
        userId: actorUserId,
        payload: { ids: docs.map((doc) => doc.id) },
        description: `Se eliminaron en lote ${docs.length} documentos PDF: [${names.join(', ')}${extra}]`,
      });
    }

    return {
      success: true,
      count: docs.length,
      message: `Se eliminaron ${docs.length} documento(s) correctamente`,
    };
  }

  private async destroyWithFile(doc: Document) {
    const fullPath = resolveSafeStorageFilePath(doc.filePath, doc.companyId, doc.fileName);
    if (existsSync(fullPath)) {
      try {
        unlinkSync(fullPath);
      } catch (err: any) {
        this.logger.warn(`No se pudo eliminar el archivo físico ${fullPath}: ${err.message}`);
      }
    }
    await doc.destroy();
  }
}
