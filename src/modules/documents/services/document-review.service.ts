import { Injectable, NotFoundException } from '@nestjs/common';
import { existsSync } from 'fs';
import { resolveSafeStorageFilePath } from '../../../common/utils/storage-path.util';
import { AuditService } from '../../audit/audit.service';
import { AuditAction } from '../../audit/audit.model';
import { NotificationsService } from '../../notifications/notifications.service';
import { DocumentStatus } from '../document.model';
import { RejectDocumentDto } from '../dto/reject-document.dto';
import { ValidateDocumentDto } from '../dto/validate-document.dto';
import { DocumentProcessingQueueService } from './document-processing-queue.service';
import { DocumentQueryService } from './document-query.service';
import { documentAuditContext } from '../helpers/document-audit-context';

const REVIEWABLE_FIELDS: Array<keyof ValidateDocumentDto> = [
  'documentType',
  'title',
  'summary',
  'documentDate',
  'tags',
  'extractedData',
  'validationNotes',
];

/**
 * Arma el payload con solo los campos enviados por el usuario.
 * `extractedData` reemplaza al anterior: el formulario envía el conjunto completo de datos clave.
 */
const buildReviewPayload = (dto: ValidateDocumentDto) => {
  const payload: Record<string, unknown> = {};
  for (const field of REVIEWABLE_FIELDS) {
    if (dto[field] !== undefined) payload[field] = dto[field];
  }
  return payload;
};

/**
 * Revisión humana del resultado de la extracción: validar, rechazar o reprocesar un documento.
 */
@Injectable()
export class DocumentReviewService {
  constructor(
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
    private readonly processingQueue: DocumentProcessingQueueService,
    private readonly documentQuery: DocumentQueryService,
  ) {}

  async validate(
    id: number,
    companyId: number,
    userId: number,
    dto: ValidateDocumentDto,
  ) {
    const doc = await this.documentQuery.findById(id, companyId);
    const changes = buildReviewPayload(dto);

    await doc.update({
      ...changes,
      status: DocumentStatus.VALIDATED,
      validatedByUserId: userId,
      validatedAt: new Date(),
    });

    await this.auditService.log({
      action: AuditAction.UPDATE,
      ...documentAuditContext(doc),
      companyId: doc.companyId,
      userId,
      payload: changes,
      description: `Documento #${doc.id} ('${doc.originalName}') validado por usuario #${userId}`,
    });

    await this.notificationsService
      .dispatch({
        type: 'DOCUMENT_PROCESSED',
        companyId: doc.companyId,
        targetUserId: userId,
        title: 'Documento Validado',
        body: `El documento '${doc.originalName}' fue validado exitosamente.`,
      })
      .catch(() => null);

    const refreshed = await this.documentQuery.findById(doc.id, companyId).catch(() => doc);
    return { message: 'Documento validado y confirmado exitosamente', document: refreshed };
  }

  async reject(
    id: number,
    companyId: number,
    userId: number,
    dto: RejectDocumentDto,
  ) {
    const doc = await this.documentQuery.findById(id, companyId);

    await doc.update({
      status: DocumentStatus.REJECTED,
      validationNotes: dto.reason,
      validatedByUserId: userId,
      validatedAt: new Date(),
    });

    await this.auditService.log({
      action: AuditAction.STATUS_CHANGE,
      ...documentAuditContext(doc),
      companyId: doc.companyId,
      userId,
      description: `Documento #${doc.id} ('${doc.originalName}') rechazado: ${dto.reason}`,
    });

    await this.notificationsService
      .dispatch({
        type: 'DOCUMENT_ERROR',
        companyId: doc.companyId,
        targetUserId: userId,
        title: 'Documento Rechazado',
        body: `El documento '${doc.originalName}' fue rechazado. Motivo: ${dto.reason}`,
      })
      .catch(() => null);

    return { message: 'Documento marcado como rechazado', document: doc };
  }

  async reprocess(
    id: number,
    companyId: number,
    actorUserId?: number,
  ) {
    const doc = await this.documentQuery.findById(id, companyId);
    const fullPath = resolveSafeStorageFilePath(doc.filePath, doc.companyId, doc.fileName);

    if (!existsSync(fullPath)) {
      throw new NotFoundException('El archivo PDF físico no se encuentra disponible en la bóveda');
    }

    await doc.update({ status: DocumentStatus.PENDING, errorMessage: null });

    this.processingQueue.enqueue(doc.id, actorUserId ?? null);
    void this.processingQueue.emitCompanyQueueSnapshot?.(companyId);

    await this.auditService.log({
      action: AuditAction.STATUS_CHANGE,
      ...documentAuditContext(doc),
      companyId: doc.companyId,
      userId: actorUserId,
      description: `Se reinició la extracción de '${doc.originalName}'`,
    });

    return { message: `Se inició el reprocesamiento de '${doc.originalName}'`, document: doc };
  }
}
