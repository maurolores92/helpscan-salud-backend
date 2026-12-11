import { Injectable } from '@nestjs/common';
import { AuditAction } from '../../audit/audit.model';
import { AuditService } from '../../audit/audit.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { TenantQuotasService } from '../../plans/services/tenant-quotas.service';
import { Document } from '../document.model';
import { DocumentExtractionResult } from '../extraction/document-extraction.types';
import { documentAuditContext } from '../helpers/document-audit-context';

/**
 * Efectos de un procesamiento OCR/IA exitoso: consumo del plan, auditoría y notificación.
 * Separado de la cola para que esta solo orqueste.
 */
@Injectable()
export class DocumentProcessingReporterService {
  constructor(
    private readonly tenantQuotasService: TenantQuotasService,
    private readonly notificationsService: NotificationsService,
    private readonly auditService: AuditService,
  ) {}

  /** Contabiliza el procesamiento y, si la extracción detectó más páginas, suma el delta al odómetro. */
  async recordUsage(
    doc: Document,
    extraction: DocumentExtractionResult,
    initialPageCount: number | null,
  ) {
    await this.tenantQuotasService.recordDocumentAiProcessing(doc.companyId, {
      tokensUsed: extraction.tokensUsed,
    });

    if (
      extraction.pageCount &&
      initialPageCount &&
      extraction.pageCount > initialPageCount
    ) {
      await this.tenantQuotasService.recordPagesUploaded(
        doc.companyId,
        extraction.pageCount - initialPageCount,
      );
    }
  }

  async logAndNotifySuccess(
    doc: Document,
    extraction: DocumentExtractionResult,
    targetUserId: number | null,
  ) {
    await this.auditService.log({
      action: AuditAction.UPDATE,
      ...documentAuditContext(doc),
      companyId: doc.companyId,
      userId: targetUserId ?? undefined,
      payload: {
        documentType: extraction.documentType,
        extractionEngine: extraction.extractionEngine,
        pageCount: extraction.pageCount,
        tokensUsed: extraction.tokensUsed,
        processingMode: extraction.processingMode,
        patientDetected: Boolean(extraction.detectedPatient),
      },
      description: `Extracción completada (${extraction.documentType}) para '${doc.originalName}'`,
    });

    const readableType = extraction.documentType.replace(/_/g, ' ');
    await this.notificationsService.dispatch({
      type: 'document.processed',
      title: `✨ Documento indexado (${readableType})`,
      body: extraction.title
        ? `${doc.originalName} — ${extraction.title}`
        : `${doc.originalName} ya está listo para consultar`,
      companyId: doc.companyId,
      targetUserId,
      extraData: {
        documentId: doc.id,
        documentType: extraction.documentType,
        link: '/documents',
      },
    });
  }
}
