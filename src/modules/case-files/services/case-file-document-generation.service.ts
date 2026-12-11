import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { PDFDocument } from 'pdf-lib';
import { Op } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { requireTenantCompanyId } from '../../../common/utils/tenant-scope.util';
import { AuditAction } from '../../audit/audit.model';
import { AuditService } from '../../audit/audit.service';
import { BenefitTypeRequirement } from '../../benefit-types/models/benefit-type-requirement.model';
import { ClinicalDocumentType } from '../../benefit-types/models/clinical-document-type.model';
import { Document } from '../../documents/document.model';
import { readDocumentPdfBuffer } from '../../documents/helpers/document-file-reader.helper';
import {
  extractPdfPages,
  formatPageRanges,
  mergePdfBuffers,
  toSafeFileName,
} from '../../documents/helpers/pdf-page-tools.helper';
import { DocumentDerivedStorageService } from '../../documents/services/document-derived-storage.service';
import { PdfEditingLoaderService } from '../../documents/services/pdf-editing-loader.service';
import { SignedPagesCarryOverService } from '../../documents/services/signed-pages-carry-over.service';
import { groupSelectionsIntoDocuments } from '../helpers/page-selection.validator';
import { CaseFileDocument } from '../models/case-file-document.model';
import { CaseFile } from '../models/case-file.model';
import { CaseFileStatusService } from './case-file-status.service';
import { CaseFilesService } from './case-files.service';
import { caseFileAuditContext } from '../helpers/case-file-audit-context';

export interface GeneratedCaseFileDocument {
  requirementId: number;
  documentId: number;
  title: string;
  pageCount: number;
}

/**
 * Convierte las hojas asociadas a cada tipo de documento (selecciones de lotes escaneados)
 * en documentos PDF propios, una vez que el expediente está completo.
 * Si el requisito admite un solo documento, une todas sus hojas (de uno o varios lotes) en un PDF.
 */
@Injectable()
export class CaseFileDocumentGenerationService {
  constructor(
    @InjectModel(CaseFileDocument)
    private readonly attachmentModel: typeof CaseFileDocument,
    @InjectModel(BenefitTypeRequirement)
    private readonly requirementModel: typeof BenefitTypeRequirement,
    @InjectModel(Document) private readonly documentModel: typeof Document,
    private readonly sequelize: Sequelize,
    private readonly caseFilesService: CaseFilesService,
    private readonly statusService: CaseFileStatusService,
    private readonly derivedStorage: DocumentDerivedStorageService,
    private readonly auditService: AuditService,
    private readonly pdfLoader: PdfEditingLoaderService,
    private readonly signedPages: SignedPagesCarryOverService,
  ) {}

  async generate(
    caseFileId: number,
    user: any,
  ): Promise<{ documents: GeneratedCaseFileDocument[] }> {
    const companyId = requireTenantCompanyId(user);
    const caseFile = await this.caseFilesService.findOwned(
      caseFileId,
      companyId,
    );
    const progress = await this.statusService.refresh(caseFile, user);
    if (!progress.isComplete) {
      throw new BadRequestException(
        'El expediente todavía no está completo: asociá hojas a todos los tipos de documento obligatorios',
      );
    }

    const selections = await this.attachmentModel.findAll({
      where: { caseFileId, pages: { [Op.ne]: null } },
      order: [
        ['position', 'ASC'],
        ['id', 'ASC'],
      ],
    });
    if (!selections.length) {
      throw new BadRequestException('No hay hojas pendientes de generar');
    }

    const requirements = await this.loadRequirements(selections);
    const sources = await this.loadSources(selections, companyId);
    const units = groupSelectionsIntoDocuments(
      selections,
      (requirementId) =>
        requirements.get(requirementId)?.allowMultiple ?? false,
    );

    const generated: GeneratedCaseFileDocument[] = [];
    for (const unit of units) {
      generated.push(
        await this.generateUnit(caseFile, unit, requirements, sources, user),
      );
    }

    await this.auditService.log({
      action: AuditAction.CREATE,
      ...caseFileAuditContext(caseFile),
      companyId,
      userId: user?.id,
      description: `Se generaron ${generated.length} documentos del expediente #${caseFileId} a partir de las hojas asociadas`,
      payload: {
        operation: 'generate_case_file_documents',
        documentIds: generated.map((item) => item.documentId),
      },
    });

    return { documents: generated };
  }

  /** Arma el PDF de un documento, lo guarda y reemplaza sus selecciones por el documento generado. */
  private async generateUnit(
    caseFile: CaseFile,
    unit: CaseFileDocument[],
    requirements: Map<number, BenefitTypeRequirement>,
    sources: Map<number, { document: Document; pdf: PDFDocument }>,
    user: any,
  ): Promise<GeneratedCaseFileDocument> {
    const requirement = requirements.get(unit[0].requirementId);
    const typeName = requirement?.documentType?.name ?? 'Documento';
    const title = unit[0].title?.trim() || typeName;
    const parts = unit.map((selection) => {
      const source = sources.get(selection.documentId);
      if (!source)
        throw new NotFoundException(
          `El documento #${selection.documentId} ya no está disponible`,
        );
      return { source, pages: selection.pages ?? [] };
    });

    const buffers = await Promise.all(
      parts.map((part) => extractPdfPages(part.source.pdf, part.pages)),
    );
    // Las hojas firmadas de los lotes conservan su firma en el documento generado.
    const carried = await this.signedPages.sealIfSigned(
      buffers.length === 1 ? buffers[0] : await mergePdfBuffers(buffers),
      parts.map((part) => ({
        document: part.source.document,
        pages: part.pages,
      })),
    );
    const singleSource =
      new Set(unit.map((item) => item.documentId)).size === 1;
    const allPages = parts.flatMap((part) => part.pages);
    const parent = parts[0].source.document;

    const { document, reused } = await this.derivedStorage.store({
      parent,
      buffer: carried.buffer,
      originalName: `${toSafeFileName(
        singleSource
          ? `${title} (p. ${formatPageRanges(allPages)})`
          : `${title} - expediente ${caseFile.id}`,
      )}.pdf`,
      title,
      pages: allPages,
      clinicalDocumentTypeId: requirement?.documentTypeId ?? null,
      documentTypeLabel: typeName,
      actorUserId: user?.id ?? null,
      sourceParts: parts.map((part) => ({
        documentId: part.source.document.id,
        pages: part.pages,
      })),
      ...(singleSource
        ? {}
        : {
            sourcePages: null,
            pageTexts: parts.flatMap((part) =>
              part.pages.map(
                (page) => part.source.document.pageTexts?.[page - 1] ?? '',
              ),
            ),
          }),
    });

    if (!reused) await this.signedPages.apply(document, carried);

    await this.replaceSelections(
      caseFile,
      unit,
      document,
      requirement?.documentTypeId ?? null,
    );

    return {
      requirementId: unit[0].requirementId,
      documentId: document.id,
      title,
      pageCount: allPages.length,
    };
  }

  private async replaceSelections(
    caseFile: CaseFile,
    unit: CaseFileDocument[],
    document: Document,
    documentTypeId: number | null,
  ): Promise<void> {
    const [first, ...rest] = unit;
    await this.sequelize.transaction(async (transaction) => {
      // Si el mismo PDF ya estaba adjunto completo (contenido idéntico), alcanza con quitar las selecciones.
      const duplicate = await this.attachmentModel.count({
        where: {
          caseFileId: caseFile.id,
          requirementId: first.requirementId,
          documentId: document.id,
          pages: null,
        },
        transaction,
      });
      const toRemove = duplicate ? unit : rest;
      if (!duplicate) {
        await first.update(
          { documentId: document.id, pages: null, title: null },
          { transaction },
        );
      }
      if (toRemove.length) {
        await this.attachmentModel.destroy({
          where: { id: toRemove.map((item) => item.id) },
          transaction,
        });
      }
      await document.update(
        {
          patientId: document.patientId ?? caseFile.patientId,
          clinicalDocumentTypeId:
            document.clinicalDocumentTypeId ?? documentTypeId,
        },
        { transaction },
      );
    });
  }

  private async loadRequirements(
    selections: CaseFileDocument[],
  ): Promise<Map<number, BenefitTypeRequirement>> {
    const requirements = await this.requirementModel.findAll({
      where: { id: [...new Set(selections.map((item) => item.requirementId))] },
      attributes: ['id', 'documentTypeId', 'allowMultiple'],
      include: [
        {
          model: ClinicalDocumentType,
          as: 'documentType',
          attributes: ['id', 'name'],
        },
      ],
    });

    return new Map(requirements.map((item) => [item.id, item]));
  }

  /** Lotes de origen de la institución, con su PDF cargado una sola vez. */
  private async loadSources(
    selections: CaseFileDocument[],
    companyId: number,
  ): Promise<Map<number, { document: Document; pdf: PDFDocument }>> {
    const documents = await this.documentModel.findAll({
      where: {
        id: [...new Set(selections.map((item) => item.documentId))],
        companyId,
      },
    });
    const entries = await Promise.all(
      documents.map(
        async (document) =>
          [
            document.id,
            {
              document,
              pdf: await this.pdfLoader.load(
                readDocumentPdfBuffer(document),
                document.originalName,
              ),
            },
          ] as const,
      ),
    );

    return new Map(entries);
  }
}
