import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { requireTenantCompanyId } from '../../../common/utils/tenant-scope.util';
import { AuditAction } from '../../audit/audit.model';
import { AuditService } from '../../audit/audit.service';
import { ClinicalDocumentType } from '../../benefit-types/models/clinical-document-type.model';
import { TenantQuotasService } from '../../plans/services/tenant-quotas.service';
import { Document } from '../document.model';
import { parseJsonObjectFromModelOutput } from '../extraction/document-extraction-result.mapper';
import { buildSplitSuggestionPrompt } from '../extraction/document-split-suggestion.prompt';
import { excludeDiscardedPages } from '../helpers/discarded-pages.policy';
import { readDocumentPdfBuffer } from '../helpers/document-file-reader.helper';
import {
  parseSplitSuggestion,
  SplitSuggestionGroup,
} from '../helpers/split-suggestion.parser';
import { DocumentAiExtractorService } from './document-ai-extractor.service';
import { GeminiDocumentClient } from './gemini-document.client';
import { documentAuditContext } from '../helpers/document-audit-context';

export interface SplitSuggestionResponse {
  pageCount: number;
  groups: SplitSuggestionGroup[];
}

/**
 * Sugiere cómo separar un PDF en documentos usando el encabezado de cada hoja.
 * Una sola consulta de texto a la IA por lote: nunca se envían las imágenes de las hojas.
 */
@Injectable()
export class DocumentSplitSuggestionService {
  private readonly logger = new Logger(DocumentSplitSuggestionService.name);

  constructor(
    @InjectModel(Document) private readonly documentModel: typeof Document,
    @InjectModel(ClinicalDocumentType)
    private readonly documentTypeModel: typeof ClinicalDocumentType,
    private readonly extractor: DocumentAiExtractorService,
    private readonly geminiClient: GeminiDocumentClient,
    private readonly tenantQuotasService: TenantQuotasService,
    private readonly auditService: AuditService,
  ) {}

  async suggest(
    documentId: number,
    user: any,
  ): Promise<SplitSuggestionResponse> {
    const companyId = requireTenantCompanyId(user);
    if (!this.extractor.isAiEnabled()) {
      throw new ServiceUnavailableException(
        'La IA no está configurada: armá los grupos a mano.',
      );
    }

    const document = await this.documentModel.findOne({
      where: { id: documentId, companyId },
    });
    if (!document)
      throw new NotFoundException('Documento no encontrado o no autorizado');

    // Las hojas descartadas se envían vacías: la IA no las agrupa y conserva la numeración.
    const discarded = new Set(document.discardedPages ?? []);
    const pageTexts = (await this.ensurePageTexts(document)).map(
      (text, index) => (discarded.has(index + 1) ? '' : text),
    );
    if (!pageTexts.some((text) => text.trim())) {
      throw new BadRequestException(
        'No se pudo leer texto en las hojas de este PDF: armá los grupos a mano.',
      );
    }

    const types = await this.documentTypeModel.findAll({
      where: { companyId, isActive: true },
      attributes: ['id', 'name', 'description'],
      order: [['name', 'ASC']],
    });
    const response = await this.geminiClient.generateFromPrompt(
      buildSplitSuggestionPrompt(pageTexts, types),
    );
    const groups = excludeDiscardedPages(
      parseSplitSuggestion(
        parseJsonObjectFromModelOutput(response.outputText),
        pageTexts.length,
        new Set(types.map((type) => type.id)),
      ),
      document.discardedPages,
    );

    await this.tenantQuotasService.recordDocumentAiProcessing(companyId, {
      tokensUsed: response.tokensUsed,
    });
    await this.auditService.log({
      action: AuditAction.AI_QUERY,
      ...documentAuditContext(document),
      companyId,
      userId: user?.id,
      description: `Sugerencia de separación con IA para '${document.originalName}' (${groups.length} grupos)`,
      payload: {
        operation: 'split_suggestion',
        tokensUsed: response.tokensUsed,
        model: response.model,
      },
    });

    return { pageCount: pageTexts.length, groups };
  }

  /** Usa el texto por hoja guardado; si falta (PDF cargado antes), lee solo los encabezados y lo guarda. */
  private async ensurePageTexts(document: Document): Promise<string[]> {
    const stored = document.pageTexts ?? [];
    if (stored.length && stored.length === document.pageCount) return stored;

    const plain = await this.extractor.extractHeaderTexts(
      readDocumentPdfBuffer(document),
      document.originalName,
    );
    if (!plain.pageTexts.length) {
      throw new ServiceUnavailableException(
        'El servicio de OCR no está disponible para leer las hojas. Intentá más tarde o armá los grupos a mano.',
      );
    }

    await document.update({ pageTexts: plain.pageTexts });
    this.logger.log(
      `Texto por hoja guardado para el documento #${document.id} (${plain.pageTexts.length} hojas)`,
    );
    return plain.pageTexts;
  }
}
