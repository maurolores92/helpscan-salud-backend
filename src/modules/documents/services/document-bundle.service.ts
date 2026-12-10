import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { requireTenantCompanyId } from '../../../common/utils/tenant-scope.util';
import { AuditAction } from '../../audit/audit.model';
import { AuditService } from '../../audit/audit.service';
import { Document } from '../document.model';
import {
  BundleDocumentsQueryDto,
  DocumentBundleMode,
} from '../dto/bundle-documents-query.dto';
import { readDocumentPdfBuffer } from '../helpers/document-file-reader.helper';
import { PDFDocument } from 'pdf-lib';
import { PdfSealService } from '../../pdf-seal/services/pdf-seal.service';
import { PdfEditingLoaderService } from './pdf-editing-loader.service';
import {
  mergePdfBuffers,
  toSafeFileName,
  zipFiles,
} from '../helpers/pdf-page-tools.helper';

export interface DocumentBundleFile {
  buffer: Buffer;
  fileName: string;
  contentType: string;
}

const numbered = (index: number, total: number) =>
  String(index + 1).padStart(Math.max(2, String(total).length), '0');

/**
 * Arma la entrega de varios documentos en el orden elegido:
 * un único PDF unido o un ZIP con archivos numerados ("01 - Autorización.pdf").
 */
@Injectable()
export class DocumentBundleService {
  constructor(
    @InjectModel(Document) private readonly documentModel: typeof Document,
    private readonly auditService: AuditService,
    private readonly pdfLoader: PdfEditingLoaderService,
    private readonly pdfSeal: PdfSealService,
  ) {}

  async build(
    query: BundleDocumentsQueryDto,
    user: any,
  ): Promise<DocumentBundleFile> {
    const companyId = requireTenantCompanyId(user);
    const ordered = await this.loadOrderedDocuments(query.ids, companyId);
    const baseName = toSafeFileName(
      query.name?.trim() || 'entrega-documentacion',
    );

    const file =
      query.mode === DocumentBundleMode.SINGLE_PDF
        ? {
            buffer: await this.buildMergedPdf(ordered),
            fileName: `${baseName}.pdf`,
            contentType: 'application/pdf',
          }
        : {
            buffer: await zipFiles(
              ordered.map((document, index) => ({
                name: `${numbered(index, ordered.length)} - ${toSafeFileName(document.title || document.originalName.replace(/\.pdf$/i, ''))}.pdf`,
                buffer: readDocumentPdfBuffer(document),
              })),
            ),
            fileName: `${baseName}.zip`,
            contentType: 'application/zip',
          };

    await this.auditService.log({
      action: AuditAction.DOWNLOAD,
      entity: 'Document',
      companyId,
      userId: user?.id,
      description: `Descarga de entrega con ${ordered.length} documentos (${query.mode === DocumentBundleMode.SINGLE_PDF ? 'PDF único' : 'ZIP'})`,
      payload: { documentIds: query.ids, mode: query.mode },
    });

    return file;
  }

  /**
   * Une los PDFs. Al unirlos, el sello de los documentos firmados deja de valer: si hay alguno,
   * el PDF de la entrega se sella completo (las firmas estampadas en las hojas se mantienen).
   */
  private async buildMergedPdf(documents: Document[]): Promise<Buffer> {
    const merged = await mergePdfBuffers(await this.prepareForMerge(documents));
    if (!documents.some((document) => document.signedAt)) return merged;

    const sealed = await this.pdfSeal.seal(await PDFDocument.load(merged), {
      signerName: 'HelpScan Salud',
      reason: 'Entrega con documentos firmados electrónicamente',
      signedAt: new Date(),
    });
    return sealed.buffer;
  }

  /** Los PDFs protegidos se desbloquean antes de unirlos (si no, sus hojas saldrían en blanco). */
  private prepareForMerge(documents: Document[]): Promise<Buffer[]> {
    return Promise.all(
      documents.map((document) =>
        this.pdfLoader.prepare(
          readDocumentPdfBuffer(document),
          document.originalName,
        ),
      ),
    );
  }

  /** Busca los documentos de la institución y los devuelve en el orden pedido. */
  private async loadOrderedDocuments(
    ids: number[],
    companyId: number,
  ): Promise<Document[]> {
    const uniqueIds = [...new Set(ids)];
    const documents = await this.documentModel.findAll({
      where: { id: uniqueIds, companyId },
      attributes: [
        'id',
        'companyId',
        'filePath',
        'fileName',
        'originalName',
        'title',
        'signedAt',
      ],
    });
    if (documents.length !== uniqueIds.length) {
      throw new NotFoundException(
        'Uno o más documentos no existen o no están autorizados',
      );
    }
    const byId = new Map(documents.map((document) => [document.id, document]));

    return uniqueIds.map((id) => byId.get(id) as Document);
  }
}
