import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { writeEncryptedVaultFile } from '../../../common/utils/vault-crypto.util';
import { TenantQuotasService } from '../../plans/services/tenant-quotas.service';
import { Document, DocumentSourcePart, DocumentStatus } from '../document.model';
import { prepareTenantPdfStorageTarget } from '../helpers/document-storage.helper';

export interface DerivedDocumentParams {
  parent: Document;
  buffer: Buffer;
  originalName: string;
  title: string;
  pages: number[];
  clinicalDocumentTypeId: number | null;
  documentTypeLabel: string | null;
  actorUserId: number | null;
  /** Texto por hoja ya armado (cuando las hojas vienen de varios documentos). Por defecto, se toma del original. */
  pageTexts?: string[] | null;
  /** Hojas del original a registrar como origen. Por defecto, `pages`; `null` si vienen de varios documentos. */
  sourcePages?: number[] | null;
  /** Hojas de cada documento de origen. Por defecto, `pages` del original. */
  sourceParts?: DocumentSourcePart[];
}

/** Texto de las hojas tomadas del original (sin volver a pasar por OCR). */
const pickPageTexts = (parent: Document, pages: number[]): string[] | null => {
  if (!parent.pageTexts?.length) return null;
  return pages.map((page) => parent.pageTexts?.[page - 1] ?? '');
};

/**
 * Guarda un PDF derivado de otro (por ejemplo, un grupo de hojas separado).
 * A diferencia de una carga normal: no vuelve a pasar por OCR/IA (ya viene clasificado)
 * y no suma hojas al odómetro del plan, porque esas páginas ya se contaron con el original.
 */
@Injectable()
export class DocumentDerivedStorageService {
  constructor(
    @InjectModel(Document) private readonly documentModel: typeof Document,
    private readonly tenantQuotasService: TenantQuotasService,
  ) {}

  async store(
    params: DerivedDocumentParams,
  ): Promise<{ document: Document; reused: boolean }> {
    const { parent, buffer } = params;
    const target = prepareTenantPdfStorageTarget(parent.companyId, {
      originalname: params.originalName,
      mimetype: 'application/pdf',
      buffer,
      size: buffer.length,
    } as Express.Multer.File);

    const existing = await this.documentModel.findOne({
      where: { companyId: parent.companyId, fileHash: target.fileHash },
    });
    if (existing) return { document: existing, reused: true };

    // Las hojas ya se contabilizaron al cargar el lote: solo se controla el espacio en disco.
    await this.tenantQuotasService.assertCanStoreDocument(parent.companyId, buffer.length, 0);
    writeEncryptedVaultFile(target.fullPhysicalPath, buffer, parent.companyId);

    const pageTexts =
      params.pageTexts !== undefined
        ? params.pageTexts
        : pickPageTexts(parent, params.pages);
    const document = await this.documentModel.create({
      companyId: parent.companyId,
      userId: params.actorUserId,
      patientId: parent.patientId,
      // Si el original tenía un paciente sugerido sin confirmar, sus partes heredan la sugerencia.
      suggestedPatientId: parent.patientId ? null : parent.suggestedPatientId,
      patientMatch: parent.patientId ? null : parent.patientMatch,
      detectedPatient: parent.detectedPatient,
      parentDocumentId: parent.id,
      sourcePages:
        params.sourcePages !== undefined ? params.sourcePages : params.pages,
      sourceParts: params.sourceParts ?? [{ documentId: parent.id, pages: params.pages }],
      clinicalDocumentTypeId: params.clinicalDocumentTypeId,
      originalName: params.originalName,
      fileName: target.physicalFileName,
      filePath: target.relativePath,
      fileSize: buffer.length,
      mimeType: 'application/pdf',
      pageCount: params.pages.length,
      source: parent.source,
      status: DocumentStatus.PROCESSED,
      processedAt: new Date(),
      title: params.title,
      documentType: params.documentTypeLabel,
      documentDate: parent.documentDate,
      fileHash: target.fileHash,
      pageTexts,
      rawText: pageTexts ? pageTexts.filter(Boolean).join('\n\n') : null,
    } as never);

    return { document, reused: false };
  }
}
