import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { writeEncryptedVaultFile } from '../../../common/utils/vault-crypto.util';
import { isPlatformSuperAdmin } from '../../../common/utils/tenant-scope.util';
import { AuditService } from '../../audit/audit.service';
import { AuditAction } from '../../audit/audit.model';
import { NotificationsService } from '../../notifications/notifications.service';
import { TenantQuotasService } from '../../plans/services/tenant-quotas.service';
import { Document, DocumentSource, DocumentStatus } from '../document.model';
import {
  assertValidPdfUpload,
  isValidPdfBufferHeader,
  prepareTenantPdfStorageTarget,
} from '../helpers/document-storage.helper';
import { parsePdfBuffer } from '../helpers/pdf-parse.helper';
import { DocumentProcessingQueueService } from './document-processing-queue.service';
import {
  DocumentUploadQueueService,
  UploadQueueSource,
} from './document-upload-queue.service';
import { documentAuditContext } from '../helpers/document-audit-context';

export interface DocumentUploader {
  id: number;
  companyId: number;
  role?: string;
  username?: string;
  name?: string;
  lastName?: string;
}

export interface ChannelIngestParams {
  companyId: number;
  buffer: Buffer;
  originalName: string;
  mimeType?: string;
  source: DocumentSource;
  sourceEmailId?: number | null;
  actorUserId?: number | null;
  channelContextLabel?: string;
}

interface StoreDocumentParams {
  companyId: number;
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  source: DocumentSource;
  actorUserId: number | null;
  sourceEmailId?: number | null;
  channelContextLabel?: string;
}

const UPLOAD_QUEUE_SOURCE_LABEL: Partial<Record<DocumentSource, UploadQueueSource>> = {
  [DocumentSource.APP_UPLOAD]: 'web',
  [DocumentSource.EMAIL]: 'email',
  [DocumentSource.WHATSAPP]: 'whatsapp',
  [DocumentSource.TELEGRAM]: 'telegram',
};

const countPdfPages = async (buffer: Buffer): Promise<number> => {
  try {
    const parsed = await parsePdfBuffer(buffer);
    return Math.max(1, Number(parsed?.numpages || 1));
  } catch {
    return 1;
  }
};

/**
 * Ingesta de documentos PDF a la bóveda cifrada del tenant: carga manual desde la app
 * y recepción automática desde canales (Email, WhatsApp, Telegram).
 * Todo ingreso pasa por la cola secuencial de subida y luego por la cola de extracción OCR/IA.
 */
@Injectable()
export class DocumentIngestionService {
  constructor(
    @InjectModel(Document)
    private readonly documentModel: typeof Document,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
    private readonly tenantQuotasService: TenantQuotasService,
    private readonly processingQueue: DocumentProcessingQueueService,
    private readonly uploadQueue: DocumentUploadQueueService,
  ) {}

  async uploadFromApp(
    file: Express.Multer.File,
    user: DocumentUploader,
  ): Promise<Document> {
    if (isPlatformSuperAdmin(user)) {
      throw new ForbiddenException(
        'El Super Administrador de plataforma no puede subir documentos.',
      );
    }
    if (!user.companyId || user.companyId <= 0) {
      throw new BadRequestException('El usuario no posee una compañía asignada');
    }

    assertValidPdfUpload(file);

    return this.uploadQueue.enqueue(
      this.buildQueueJob(user.companyId, user.id, file.originalname, DocumentSource.APP_UPLOAD),
      async () => {
        const result = await this.storeDocument({
          companyId: user.companyId,
          buffer: file.buffer,
          originalName: file.originalname,
          mimeType: file.mimetype,
          source: DocumentSource.APP_UPLOAD,
          actorUserId: user.id,
        });

        if (result.isDuplicate) {
          throw new BadRequestException(
            `Este archivo PDF ya se encuentra registrado en su compañía como '${result.document.originalName}'`,
          );
        }
        return result.document;
      },
    );
  }

  async uploadMultipleFromApp(files: Express.Multer.File[], user: DocumentUploader) {
    if (!files || files.length === 0) {
      throw new BadRequestException('No se han enviado archivos para subir');
    }

    const results = await Promise.allSettled(
      files.map((file) => this.uploadFromApp(file, user)),
    );

    const uploaded: Document[] = [];
    const errors: Array<{ fileName: string; reason: string }> = [];

    results.forEach((res, index) => {
      if (res.status === 'fulfilled') {
        uploaded.push(res.value);
        return;
      }
      errors.push({
        fileName: files[index]?.originalname || `Archivo #${index + 1}`,
        reason: res.reason?.message || 'Error al procesar el archivo',
      });
    });

    return {
      total: files.length,
      successCount: uploaded.length,
      failedCount: errors.length,
      documents: uploaded,
      errors,
    };
  }

  /**
   * Ingesta unificada de buffers PDF provenientes de canales automáticos
   * (Correo IMAP, WhatsApp, Telegram). Un duplicado por hash no es error: se devuelve el existente.
   */
  async ingestPdfFromChannel(
    params: ChannelIngestParams,
  ): Promise<{ document: Document; isDuplicate: boolean }> {
    const companyId = Number(params.companyId);
    if (!Number.isInteger(companyId) || companyId <= 0) {
      throw new ForbiddenException(
        'Acceso denegado: Se requiere pertenecer a una compañía activa para operar con documentos.',
      );
    }

    if (!isValidPdfBufferHeader(params.buffer)) {
      throw new BadRequestException(
        `El archivo '${params.originalName}' no posee una cabecera PDF válida (%PDF-).`,
      );
    }

    return this.uploadQueue.enqueue(
      this.buildQueueJob(companyId, params.actorUserId || 0, params.originalName, params.source),
      () =>
        this.storeDocument({
          companyId,
          buffer: params.buffer,
          originalName: params.originalName,
          mimeType: params.mimeType || 'application/pdf',
          source: params.source,
          actorUserId: params.actorUserId ?? null,
          sourceEmailId: params.sourceEmailId ?? null,
          channelContextLabel: params.channelContextLabel,
        }),
    );
  }

  private buildQueueJob(
    companyId: number,
    userId: number,
    fileName: string,
    source: DocumentSource,
  ) {
    return {
      companyId,
      userId,
      fileName,
      source: UPLOAD_QUEUE_SOURCE_LABEL[source] || ('sync' as UploadQueueSource),
    };
  }

  /**
   * Deduplica por hash, valida cuota, cifra en bóveda, registra el documento,
   * audita, notifica y lo encola para extracción.
   */
  private async storeDocument(
    params: StoreDocumentParams,
  ): Promise<{ document: Document; isDuplicate: boolean }> {
    const { companyId, buffer } = params;
    const target = prepareTenantPdfStorageTarget(companyId, {
      originalname: params.originalName,
      mimetype: params.mimeType,
      buffer,
      size: buffer.length,
    } as Express.Multer.File);

    const existing = await this.documentModel.findOne({
      where: { companyId, fileHash: target.fileHash },
    });
    if (existing) return { document: existing, isDuplicate: true };

    const pageCount = await countPdfPages(buffer);
    await this.tenantQuotasService.assertCanStoreDocument(companyId, buffer.length, pageCount);

    writeEncryptedVaultFile(target.fullPhysicalPath, buffer, companyId);

    const document = await this.documentModel.create({
      companyId,
      userId: params.actorUserId,
      originalName: params.originalName,
      fileName: target.physicalFileName,
      filePath: target.relativePath,
      fileSize: buffer.length,
      mimeType: params.mimeType,
      pageCount,
      source: params.source,
      sourceEmailId: params.sourceEmailId ?? null,
      status: DocumentStatus.PENDING,
      fileHash: target.fileHash,
    } as never);

    // Odómetro acumulativo: suma hojas y nunca disminuye al borrar
    await this.tenantQuotasService.recordPagesUploaded(companyId, pageCount);

    await this.logAndNotifyIngestion(document, params);

    this.processingQueue.enqueue(document.id, params.actorUserId ?? undefined);
    void this.processingQueue.emitCompanyQueueSnapshot?.(companyId);

    return { document, isDuplicate: false };
  }

  private async logAndNotifyIngestion(document: Document, params: StoreDocumentParams) {
    const contextSuffix = params.channelContextLabel ? ` (${params.channelContextLabel})` : '';
    const isAppUpload = params.source === DocumentSource.APP_UPLOAD;

    await this.auditService.log({
      action: AuditAction.UPLOAD,
      ...documentAuditContext(document),
      companyId: params.companyId,
      userId: params.actorUserId ?? undefined,
      payload: {
        documentId: document.id,
        fileName: document.fileName,
        filePath: document.filePath,
        size: document.fileSize,
        source: document.source,
        sourceEmailId: params.sourceEmailId ?? null,
        context: params.channelContextLabel || null,
      },
      description: isAppUpload
        ? `Se subió el documento PDF '${document.originalName}' desde la aplicación`
        : `Se ingresó '${document.originalName}' vía ${params.source}${contextSuffix}`,
    });

    await this.notificationsService.dispatch({
      type: 'document.uploaded',
      title: params.source === DocumentSource.EMAIL ? '📄 PDF ingresado por Correo' : '📄 Documento ingresado',
      body: `Se recibió '${document.originalName}'${contextSuffix} y comenzó la extracción automática de datos`,
      companyId: params.companyId,
      actorUser: params.actorUserId ? { id: params.actorUserId } : null,
      extraData: { documentId: document.id, link: '/documents' },
    });
  }
}
