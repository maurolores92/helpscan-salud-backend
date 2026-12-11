import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { requireTenantCompanyId } from '../../../common/utils/tenant-scope.util';
import { AuditAction } from '../../audit/audit.model';
import { AuditService } from '../../audit/audit.service';
import { ClinicalDocumentType } from '../../benefit-types/models/clinical-document-type.model';
import { Document } from '../document.model';
import { SplitDocumentDto, SplitSegmentDto } from '../dto/split-document.dto';
import { readDocumentPdfBuffer } from '../helpers/document-file-reader.helper';
import {
  extractPdfPages,
  findOutOfRangePage,
  formatPageRanges,
  toSafeFileName,
} from '../helpers/pdf-page-tools.helper';
import { DocumentDerivedStorageService } from './document-derived-storage.service';
import { PdfEditingLoaderService } from './pdf-editing-loader.service';
import { SignedPagesCarryOverService } from './signed-pages-carry-over.service';
import { documentAuditContext } from '../helpers/document-audit-context';

export interface SplitResultItem {
  segmentIndex: number;
  reused: boolean;
  document: Pick<
    Document,
    'id' | 'title' | 'originalName' | 'pageCount' | 'clinicalDocumentTypeId'
  >;
}

const uniquePages = (pages: number[]) => [...new Set(pages)];

const baseName = (fileName: string) => fileName.replace(/\.pdf$/i, '');

/**
 * Separa un PDF en varios documentos nuevos (uno por grupo de hojas).
 * El original se conserva intacto como respaldo.
 */
@Injectable()
export class DocumentSplitService {
  constructor(
    @InjectModel(Document) private readonly documentModel: typeof Document,
    @InjectModel(ClinicalDocumentType)
    private readonly documentTypeModel: typeof ClinicalDocumentType,
    private readonly derivedStorage: DocumentDerivedStorageService,
    private readonly auditService: AuditService,
    private readonly pdfLoader: PdfEditingLoaderService,
    private readonly signedPages: SignedPagesCarryOverService,
  ) {}

  async split(
    parentId: number,
    dto: SplitDocumentDto,
    user: any,
  ): Promise<{ parentDocumentId: number; documents: SplitResultItem[] }> {
    const companyId = requireTenantCompanyId(user);
    const parent = await this.documentModel.findOne({
      where: { id: parentId, companyId },
    });
    if (!parent)
      throw new NotFoundException('Documento no encontrado o no autorizado');

    const source = await this.pdfLoader.load(
      readDocumentPdfBuffer(parent),
      parent.originalName,
    );
    const segments = dto.segments.map((segment) => ({
      ...segment,
      pages: uniquePages(segment.pages),
    }));
    this.assertPagesInRange(segments, source.getPageCount());
    const typeNames = await this.loadTypeNames(segments, companyId);

    const results: SplitResultItem[] = [];
    for (const [index, segment] of segments.entries()) {
      const typeName = segment.clinicalDocumentTypeId
        ? (typeNames.get(segment.clinicalDocumentTypeId) ?? null)
        : null;
      const title = segment.title?.trim() || typeName || `Parte ${index + 1}`;
      const pagesLabel = formatPageRanges(segment.pages);
      const segmentPdf = await this.signedPages.sealIfSigned(
        await extractPdfPages(source, segment.pages),
        [{ document: parent, pages: segment.pages }],
      );
      const { document, reused } = await this.derivedStorage.store({
        parent,
        buffer: segmentPdf.buffer,
        originalName: `${toSafeFileName(`${baseName(parent.originalName)} - ${title} (p. ${pagesLabel})`)}.pdf`,
        title,
        pages: segment.pages,
        clinicalDocumentTypeId: segment.clinicalDocumentTypeId ?? null,
        documentTypeLabel: typeName,
        actorUserId: user?.id ?? null,
      });
      if (!reused) {
        await this.signedPages.apply(document, segmentPdf);
      }
      results.push({
        segmentIndex: index,
        reused,
        document: {
          id: document.id,
          title: document.title,
          originalName: document.originalName,
          pageCount: document.pageCount,
          clinicalDocumentTypeId: document.clinicalDocumentTypeId,
        },
      });
    }

    await this.auditService.log({
      action: AuditAction.CREATE,
      ...documentAuditContext(parent),
      companyId,
      userId: user?.id,
      description: `Se separó '${parent.originalName}' en ${results.length} documentos`,
      payload: {
        operation: 'split_document',
        createdDocumentIds: results.map((item) => item.document.id),
      },
    });

    return { parentDocumentId: parent.id, documents: results };
  }

  private assertPagesInRange(segments: SplitSegmentDto[], pageCount: number) {
    for (const [index, segment] of segments.entries()) {
      const invalid = findOutOfRangePage(segment.pages, pageCount);
      if (invalid !== undefined) {
        throw new BadRequestException(
          `El grupo ${index + 1} incluye la hoja ${invalid}, pero el PDF tiene ${pageCount} hojas`,
        );
      }
    }
  }

  /** Nombres de los tipos de documento usados, validando que sean de la institución. */
  private async loadTypeNames(
    segments: SplitSegmentDto[],
    companyId: number,
  ): Promise<Map<number, string>> {
    const ids = [
      ...new Set(
        segments
          .map((segment) => segment.clinicalDocumentTypeId)
          .filter((id): id is number => Boolean(id)),
      ),
    ];
    if (!ids.length) return new Map();

    const types = await this.documentTypeModel.findAll({
      where: { id: ids, companyId },
      attributes: ['id', 'name'],
    });
    if (types.length !== ids.length) {
      throw new NotFoundException(
        'Uno o más tipos de documento no existen o no están autorizados',
      );
    }

    return new Map(types.map((type) => [type.id, type.name]));
  }
}
