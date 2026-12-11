import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { requireTenantCompanyId } from '../../../common/utils/tenant-scope.util';
import { AuditAction } from '../../audit/audit.model';
import { AuditService } from '../../audit/audit.service';
import { Document } from '../document.model';
import { UpdateDiscardedPagesDto } from '../dto/update-discarded-pages.dto';
import {
  diffDiscardedPages,
  findDiscardedPagesInUse,
  normalizePages,
  PageUsage,
} from '../helpers/discarded-pages.policy';
import { formatPageRanges } from '../helpers/page-range.formatter';
import { documentAuditContext } from '../helpers/document-audit-context';

export interface DocumentPageStatus {
  pageCount: number | null;
  discardedPages: number[];
  /** Hojas ya usadas: en una selección de expediente (`caseFileId`) o en un documento generado (`null`). */
  usedPages: PageUsage[];
}

/**
 * Hojas del lote ya usadas: selecciones de expedientes y documentos generados a partir del lote
 * (con origen registrado por partes o, en documentos antiguos, por `source_pages`).
 */
const PAGE_USAGE_SQL = `
  SELECT (jsonb_array_elements_text(cfd.pages))::int AS page, cfd.case_file_id AS "caseFileId"
    FROM case_file_documents cfd
   WHERE cfd.document_id = :documentId AND cfd.pages IS NOT NULL
  UNION
  SELECT (jsonb_array_elements_text(part -> 'pages'))::int AS page, NULL AS "caseFileId"
    FROM documents child
    CROSS JOIN LATERAL jsonb_array_elements(child.source_parts) AS part
   WHERE child.company_id = :companyId
     AND child.source_parts IS NOT NULL
     AND (part ->> 'documentId')::int = :documentId
  UNION
  SELECT unnest(legacy.source_pages) AS page, NULL AS "caseFileId"
    FROM documents legacy
   WHERE legacy.company_id = :companyId
     AND legacy.source_parts IS NULL
     AND legacy.parent_document_id = :documentId`;

/**
 * Descarte lógico de hojas de un lote (en blanco, separadores, duplicadas). El PDF original no se
 * modifica: las hojas descartadas no se asocian a expedientes y cuentan como resueltas en la bandeja.
 */
@Injectable()
export class DocumentPageDiscardService {
  constructor(
    @InjectModel(Document) private readonly documentModel: typeof Document,
    private readonly sequelize: Sequelize,
    private readonly auditService: AuditService,
  ) {}

  async getPageStatus(
    documentId: number,
    user: any,
  ): Promise<DocumentPageStatus> {
    const companyId = requireTenantCompanyId(user);
    const document = await this.findOwned(documentId, companyId);

    return {
      pageCount: document.pageCount,
      discardedPages: document.discardedPages ?? [],
      usedPages: await this.findPageUsage(document.id, companyId),
    };
  }

  /** Reemplaza la lista de hojas descartadas: las nuevas se descartan y las que faltan se restauran. */
  async updateDiscardedPages(
    documentId: number,
    dto: UpdateDiscardedPagesDto,
    user: any,
  ): Promise<DocumentPageStatus> {
    const companyId = requireTenantCompanyId(user);
    const document = await this.findOwned(documentId, companyId);
    const pages = normalizePages(dto.pages);
    this.assertInRange(pages, document.pageCount);

    const previous = document.discardedPages ?? [];
    const changes = diffDiscardedPages(previous, pages);
    const usedPages = await this.findPageUsage(document.id, companyId);
    const inUse = findDiscardedPagesInUse(changes.discarded, usedPages);
    if (inUse.length) {
      throw new ConflictException(
        `Las hojas ${formatPageRanges(inUse)} ya están asociadas a un expediente o forman parte de un documento generado: no se pueden descartar`,
      );
    }
    if (!changes.discarded.length && !changes.restored.length) {
      return {
        pageCount: document.pageCount,
        discardedPages: previous,
        usedPages,
      };
    }

    await document.update({ discardedPages: pages.length ? pages : null });
    await this.auditService.log({
      action: AuditAction.UPDATE,
      ...documentAuditContext(document),
      companyId,
      userId: user?.id,
      description: this.describeChanges(document.originalName, changes),
      payload: {
        operation: 'discard_pages',
        ...changes,
        discardedPages: pages,
      },
    });

    return { pageCount: document.pageCount, discardedPages: pages, usedPages };
  }

  private async findOwned(
    documentId: number,
    companyId: number,
  ): Promise<Document> {
    const document = await this.documentModel.findOne({
      where: { id: documentId, companyId },
      attributes: ['id', 'originalName', 'pageCount', 'discardedPages'],
    });
    if (!document)
      throw new NotFoundException('Documento no encontrado o no autorizado');

    return document;
  }

  private findPageUsage(
    documentId: number,
    companyId: number,
  ): Promise<PageUsage[]> {
    return this.sequelize.query<PageUsage>(PAGE_USAGE_SQL, {
      replacements: { documentId, companyId },
      type: QueryTypes.SELECT,
    });
  }

  private assertInRange(pages: number[], pageCount: number | null): void {
    const outOfRange = pageCount
      ? pages.find((page) => page > pageCount)
      : undefined;
    if (outOfRange === undefined) return;
    throw new BadRequestException(
      `La hoja ${outOfRange} no existe: el PDF tiene ${pageCount} hojas`,
    );
  }

  private describeChanges(
    name: string,
    changes: { discarded: number[]; restored: number[] },
  ): string {
    const parts = [
      changes.discarded.length
        ? `descartadas: ${formatPageRanges(changes.discarded)}`
        : null,
      changes.restored.length
        ? `restauradas: ${formatPageRanges(changes.restored)}`
        : null,
    ].filter(Boolean);

    return `Hojas de '${name}' ${parts.join(' · ')}`;
  }
}
