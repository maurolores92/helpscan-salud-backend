import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { requireTenantCompanyId } from '../../../common/utils/tenant-scope.util';
import { AuditAction } from '../../audit/audit.model';
import { AuditService } from '../../audit/audit.service';
import { Document, PageSignature } from '../../documents/document.model';
import { readDocumentPdfBuffer } from '../../documents/helpers/document-file-reader.helper';
import {
  buildSignatureInfo,
  getPageSignatures,
} from '../../documents/helpers/page-signatures.helper';
import { formatPageRanges } from '../../documents/helpers/pdf-page-tools.helper';
import { PdfEditingLoaderService } from '../../documents/services/pdf-editing-loader.service';
import { PdfSealService } from '../../pdf-seal/services/pdf-seal.service';
import { Users } from '../../users/users.model';
import {
  SignatureActor,
  UserSignatureService,
} from '../../users/services/user-signature.service';
import { SignDocumentDto } from '../dto/sign-document.dto';
import { SignaturePlacementDto } from '../dto/signature-placement.dto';
import {
  buildSignatureCaption,
  buildSignerName,
} from '../helpers/signature-caption.formatter';
import { drawSignatureStamp } from '../helpers/signature-stamp.renderer';
import { SignedDocumentWriterService } from './signed-document-writer.service';
import { documentAuditContext } from '../../documents/helpers/document-audit-context';

export interface SignDocumentResult {
  originalDocumentId: number;
  document: Pick<
    Document,
    'id' | 'title' | 'originalName' | 'pageCount' | 'signedAt' | 'signatureInfo'
  >;
  /** Hojas firmadas en esta operación. */
  signedPages: number[];
  replacedAttachments: number;
}

/** Tolerancia de redondeo del navegador al validar que el recuadro no se salga de la hoja. */
const EDGE_TOLERANCE = 0.001;

/**
 * Firma hojas de un documento con la firma del usuario logueado: estampa la imagen y la leyenda
 * en cada hoja elegida y sella el PDF (PAdES). Un documento puede acumular firmas en varias hojas
 * y de varias personas; cada firma nueva vuelve a sellar el PDF completo.
 */
@Injectable()
export class DocumentSigningService {
  constructor(
    @InjectModel(Document) private readonly documentModel: typeof Document,
    @InjectModel(Users) private readonly userModel: typeof Users,
    private readonly pdfLoader: PdfEditingLoaderService,
    private readonly pdfSeal: PdfSealService,
    private readonly writer: SignedDocumentWriterService,
    private readonly userSignatures: UserSignatureService,
    private readonly auditService: AuditService,
  ) {}

  async sign(
    documentId: number,
    dto: SignDocumentDto,
    actor: SignatureActor,
  ): Promise<SignDocumentResult> {
    const companyId = requireTenantCompanyId(actor);
    const userId = Number(actor.id);
    const current = await this.findSignable(documentId, companyId);
    const signaturePng = await this.userSignatures.readSignaturePng(userId);
    if (!signaturePng) {
      throw new BadRequestException(
        'Primero cargá tu firma en "Mi perfil" para poder firmar documentos.',
      );
    }

    const pdf = await this.pdfLoader.load(
      readDocumentPdfBuffer(current),
      current.originalName,
    );
    this.assertPlacements(dto.placements, pdf.getPageCount());

    const signerName = await this.resolveSignerName(userId);
    const signedAt = new Date();
    const captionLines = buildSignatureCaption(signerName, signedAt);
    for (const placement of dto.placements) {
      await drawSignatureStamp(
        pdf,
        pdf.getPage(placement.page - 1),
        placement,
        {
          signaturePng,
          captionLines,
        },
      );
    }
    const sealed = await this.pdfSeal.seal(pdf, {
      signerName,
      reason: `Firmado electrónicamente por ${signerName}`,
      signedAt,
    });

    const added: PageSignature[] = dto.placements.map(({ page }) => ({
      page,
      signerName,
      signerUserId: userId,
      signedAt: signedAt.toISOString(),
    }));
    const version = {
      buffer: sealed.buffer,
      signedByUserId: userId,
      signatureInfo: buildSignatureInfo(
        [...getPageSignatures(current.signatureInfo), ...added],
        sealed,
      ),
    };
    const { document, replacedAttachments } = current.signedAt
      ? {
          document: await this.writer.replaceSignedFile(current, version),
          replacedAttachments: 0,
        }
      : await this.writer.createSignedCopy(
          current,
          version,
          pdf.getPageCount(),
        );

    const signedPages = [...new Set(added.map((item) => item.page))].sort(
      (a, b) => a - b,
    );
    // Un registro por expediente donde está adjunto: la firma aparece en el historial de cada uno
    const entry = {
      action: AuditAction.SIGN,
      ...documentAuditContext({
        id: document.id,
        patientId: document.patientId ?? current.patientId,
      }),
      companyId,
      userId,
      description: `${signerName} firmó electrónicamente '${current.originalName}' (${signedPages.length === 1 ? 'hoja' : 'hojas'} ${formatPageRanges(signedPages)})`,
      payload: {
        operation: 'sign_document',
        originalDocumentId: current.id,
        signedDocumentId: document.id,
        pages: signedPages,
        sha256: sealed.sha256,
        certificate: sealed.certificateSubject,
        replacedAttachments,
      },
    };
    const caseFileIds = await this.writer.findCaseFileIds(document.id);
    await this.auditService.logMany(
      caseFileIds.length
        ? caseFileIds.map((caseFileId) => ({ ...entry, caseFileId }))
        : [entry],
    );

    return {
      originalDocumentId: current.id,
      document: {
        id: document.id,
        title: document.title,
        originalName: document.originalName,
        pageCount: document.pageCount,
        signedAt,
        signatureInfo: version.signatureInfo,
      },
      signedPages,
      replacedAttachments,
    };
  }

  private async findSignable(
    documentId: number,
    companyId: number,
  ): Promise<Document> {
    const document = await this.documentModel.findOne({
      where: { id: documentId, companyId },
    });
    if (!document)
      throw new NotFoundException('Documento no encontrado o no autorizado');

    const children = await this.documentModel.count({
      where: { parentDocumentId: document.id, companyId },
    });
    if (children > 0) {
      throw new BadRequestException(
        'Este lote ya tiene hojas separadas en otros documentos: firmá cada documento por separado.',
      );
    }
    return document;
  }

  private assertPlacements(
    placements: SignaturePlacementDto[],
    pageCount: number,
  ): void {
    for (const placement of placements) {
      if (placement.page > pageCount) {
        throw new BadRequestException(
          `El PDF tiene ${pageCount} hojas: no existe la hoja ${placement.page}.`,
        );
      }
      if (
        placement.x + placement.width > 1 + EDGE_TOLERANCE ||
        placement.y + placement.height > 1 + EDGE_TOLERANCE
      ) {
        throw new BadRequestException(
          `La firma de la hoja ${placement.page} debe quedar dentro de la hoja.`,
        );
      }
    }
  }

  private async resolveSignerName(userId: number): Promise<string> {
    const user = await this.userModel.findByPk(userId, {
      attributes: ['name', 'lastName'],
    });
    return buildSignerName(user ?? {});
  }
}
