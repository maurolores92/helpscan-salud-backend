import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { Document, DocumentStatus } from '../document.model';
import { DocumentAiExtractorService } from './document-ai-extractor.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { DocumentProcessingReporterService } from './document-processing-reporter.service';
import { resolveSafeStorageFilePath } from '../../../common/utils/storage-path.util';

interface QueuedDocumentJob {
  documentId: number;
  actorUserId?: number | null;
}

// Extracción y análisis OCR/IA estrictamente de 1 en 1 para proteger CPU y RAM
const MAX_CONCURRENT_EXTRACTIONS = 1;

export interface CompanyProcessingQueueSnapshot {
  isProcessing: boolean;
  pendingCount: number;
  processingCount: number;
  totalInQueue: number;
  items: Array<{
    id: number;
    originalName: string;
    status: DocumentStatus;
    source: string;
    createdAt: Date;
  }>;
}

export type DocumentPostProcessHook = (doc: Document) => Promise<void> | void;

/**
 * Cola asíncrona controlada para procesar la extracción OCR/IA de PDFs
 * sin saturar la memoria ni el CPU del servidor ante ráfagas de escaneos SFTP.
 */
@Injectable()
export class DocumentProcessingQueueService implements OnApplicationBootstrap {
  private readonly logger = new Logger(DocumentProcessingQueueService.name);
  private readonly queue: QueuedDocumentJob[] = [];
  private readonly enqueuedIds = new Set<number>();
  private readonly postProcessHooks: DocumentPostProcessHook[] = [];
  private activeWorkers = 0;

  registerPostProcessHook(hook: DocumentPostProcessHook): void {
    this.postProcessHooks.push(hook);
  }

  constructor(
    @InjectModel(Document)
    private readonly documentModel: typeof Document,
    private readonly extractorService: DocumentAiExtractorService,
    private readonly notificationsService: NotificationsService,
    private readonly reporter: DocumentProcessingReporterService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;

    try {
      const pendingDocs = await this.documentModel.findAll({
        where: {
          status: {
            [Op.in]: [DocumentStatus.PENDING, DocumentStatus.PROCESSING],
          },
        },
        attributes: ['id'],
        order: [['createdAt', 'ASC']],
        limit: 50,
      });

      for (const doc of pendingDocs) {
        this.enqueue(doc.id, null);
      }
    } catch (err: any) {
      this.logger.warn(
        `No se pudieron re-encolar documentos pendientes al inicio: ${err?.message}`,
      );
    }
  }

  enqueue(documentId: number, actorUserId?: number | null): void {
    if (this.enqueuedIds.has(documentId)) return;
    this.enqueuedIds.add(documentId);
    this.queue.push({ documentId, actorUserId });
    setImmediate(() => this.drainQueue());
  }

  async getCompanyQueueSnapshot(
    companyId: number,
  ): Promise<CompanyProcessingQueueSnapshot> {
    const activeDocs = await this.documentModel.findAll({
      where: {
        companyId,
        status: {
          [Op.in]: [DocumentStatus.PENDING, DocumentStatus.PROCESSING],
        },
      },
      attributes: ['id', 'originalName', 'status', 'source', 'createdAt'],
      order: [['createdAt', 'ASC']],
      limit: 50,
    });

    let pendingCount = 0;
    let processingCount = 0;
    for (const d of activeDocs) {
      if (d.status === DocumentStatus.PROCESSING) processingCount++;
      else pendingCount++;
    }

    const sortedItems = [...activeDocs]
      .sort((a, b) => {
        if (a.status === b.status) return 0;
        return a.status === DocumentStatus.PROCESSING ? -1 : 1;
      })
      .slice(0, 10)
      .map((d) => ({
        id: d.id,
        originalName: d.originalName,
        status: d.status,
        source: d.source,
        createdAt: d.createdAt,
      }));

    const totalInQueue = pendingCount + processingCount;
    return {
      isProcessing: totalInQueue > 0,
      pendingCount,
      processingCount,
      totalInQueue,
      items: sortedItems,
    };
  }

  async emitCompanyQueueSnapshot(companyId: number): Promise<void> {
    if (!companyId || companyId <= 0 || process.env.NODE_ENV === 'test') return;
    try {
      const snapshot = await this.getCompanyQueueSnapshot(companyId);
      (this.notificationsService as any).emitCompanyEvent?.(
        companyId,
        'documents:queue-status',
        snapshot,
      );
    } catch (err: any) {
      this.logger.warn(
        `No se pudo emitir estado de cola para compañía #${companyId}: ${err?.message}`,
      );
    }
  }

  private emitCompanyDocumentUpdate(
    doc: Document,
    status: DocumentStatus,
    action: 'processing' | 'processed' | 'error',
  ): void {
    void this.emitCompanyQueueSnapshot(doc.companyId);
    if (!doc.companyId || doc.companyId <= 0 || process.env.NODE_ENV === 'test')
      return;
    (this.notificationsService as any).emitCompanyEvent?.(
      doc.companyId,
      'documents:updated',
      {
        companyId: doc.companyId,
        documentId: doc.id,
        status,
        source: doc.source,
        action,
      },
    );
  }

  private drainQueue(): void {
    while (
      this.activeWorkers < MAX_CONCURRENT_EXTRACTIONS &&
      this.queue.length > 0
    ) {
      const job = this.queue.shift()!;
      this.activeWorkers++;

      this.processDocumentNow(job.documentId, job.actorUserId)
        .catch((err) => {
          this.logger.error(
            `Error no controlado en cola de documento #${job.documentId}: ${err?.message}`,
          );
        })
        .finally(() => {
          this.enqueuedIds.delete(job.documentId);
          this.activeWorkers--;
          if (this.queue.length > 0) {
            setImmediate(() => this.drainQueue());
          }
        });
    }
  }

  async processDocumentNow(
    documentId: number,
    actorUserId?: number | null,
  ): Promise<Document | null> {
    const doc = await this.documentModel.findByPk(documentId);
    if (!doc) return null;

    const targetUserId = actorUserId ?? doc.userId ?? null;
    const initialPageCount = doc.pageCount;
    await doc.update({ status: DocumentStatus.PROCESSING, errorMessage: null });
    this.emitCompanyDocumentUpdate(doc, DocumentStatus.PROCESSING, 'processing');

    try {
      const fullPath = resolveSafeStorageFilePath(doc.filePath, doc.companyId, doc.fileName);
      const extraction = await this.extractorService.extractFromFile(
        fullPath,
        doc.originalName,
        doc.companyId,
      );

      const nextStatus =
        doc.status === DocumentStatus.VALIDATED
          ? DocumentStatus.VALIDATED
          : DocumentStatus.PENDING_APPROVAL;

      await doc.update({
        status: nextStatus,
        documentType: extraction.documentType,
        title: extraction.title,
        summary: extraction.summary,
        documentDate: extraction.documentDate,
        tags: extraction.tags,
        extractedData: extraction.extractedData,
        rawText: extraction.rawText,
        pageTexts: extraction.pageTexts.length ? extraction.pageTexts : null,
        detectedPatient: extraction.detectedPatient,
        pageCount: extraction.pageCount,
        aiConfidence: extraction.aiConfidence,
        extractionEngine: extraction.extractionEngine,
        processedAt: new Date(),
        errorMessage: null,
      });

      await this.reporter.recordUsage(doc, extraction, initialPageCount);
      await this.reporter.logAndNotifySuccess(doc, extraction, targetUserId);
      this.emitCompanyDocumentUpdate(doc, nextStatus, 'processed');
      await this.runPostProcessHooks(doc);

      return doc;
    } catch (error: any) {
      const errMsg = error?.message || 'Fallo desconocido durante el análisis del PDF';
      this.logger.error(`Fallo procesando documento #${doc.id}: ${errMsg}`);

      await doc.update({ status: DocumentStatus.ERROR, errorMessage: errMsg });
      this.emitCompanyDocumentUpdate(doc, DocumentStatus.ERROR, 'error');

      await this.notificationsService.dispatch({
        type: 'document.error',
        title: '⚠️ Error al procesar PDF',
        body: `No se pudo analizar '${doc.originalName}': ${errMsg}`,
        companyId: doc.companyId,
        targetUserId,
        extraData: { documentId: doc.id, link: '/documents' },
      });

      return doc;
    }
  }

  private async runPostProcessHooks(doc: Document) {
    for (const hook of this.postProcessHooks) {
      try {
        await hook(doc);
      } catch (hookErr: any) {
        this.logger.warn(`Error en hook post-proceso para documento #${doc.id}: ${hookErr?.message}`);
      }
    }
  }
}
