import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Sequelize } from 'sequelize-typescript';
import { requireTenantCompanyId } from '../../../common/utils/tenant-scope.util';
import { AuditAction } from '../../audit/audit.model';
import { AuditService } from '../../audit/audit.service';
import { CaseFileDocument } from '../../case-files/models/case-file-document.model';
import {
  Document,
  DocumentSignatureInfo,
} from '../../documents/document.model';
import { readDocumentPdfBuffer } from '../../documents/helpers/document-file-reader.helper';
import { toSafeFileName } from '../../documents/helpers/pdf-page-tools.helper';
import { DocumentDerivedStorageService } from '../../documents/services/document-derived-storage.service';
import { PdfEditingLoaderService } from '../../documents/services/pdf-editing-loader.service';
import { PdfSealService } from '../../pdf-seal/services/pdf-seal.service';
import { Users } from '../../users/users.model';
import {
  SignatureActor,
  UserSignatureService,
} from '../../users/services/user-signature.service';
import { SignDocumentDto } from '../dto/sign-document.dto';
import {
  buildSignatureCaption,
  buildSignerName,
} from '../helpers/signature-caption.formatter';
import { drawSignatureStamp } from '../helpers/signature-stamp.renderer';

export interface SignDocumentResult {
  originalDocumentId: number;
  document: Pick<
    Document,
    'id' | 'title' | 'originalName' | 'pageCount' | 'signedAt' | 'signatureInfo'
  >;
  replacedAttachments: number;
}

/** Tolerancia de redondeo del navegador al validar que el recuadro no se salga de la hoja. */
const EDGE_TOLERANCE = 0.001;

const pageRange = (count: number) =>
  Array.from({ length: count }, (_, index) => index + 1);

/**
 * Firma un documento con la firma del usuario logueado: estampa la imagen y la leyenda en la hoja
 * elegida, sella el PDF (PAdES) y guarda el resultado como documento nuevo que reemplaza al
 * original en los expedientes. El original se conserva intacto.
 */
@Injectable()
export class DocumentSigningService {
  constructor(
    @InjectModel(Document) private readonly documentModel: typeof Document,
    @InjectModel(CaseFileDocument)
    private readonly attachmentModel: typeof CaseFileDocument,
    @InjectModel(Users) private readonly userModel: typeof Users,
    private readonly sequelize: Sequelize,
    private readonly pdfLoader: PdfEditingLoaderService,
    private readonly pdfSeal: PdfSealService,
    private readonly derivedStorage: DocumentDerivedStorageService,
    private readonly userSignatures: UserSignatureService,
    private readonly auditService: AuditService,
  ) {}

  async sign(
    documentId: number,
    dto: SignDocumentDto,
    actor: SignatureActor,
  ): Promise<SignDocumentResult> {
    const companyId = requireTenantCompanyId(actor);
    const original = await this.findSignable(documentId, companyId);
    const signaturePng = await this.userSignatures.readSignaturePng(
      Number(actor.id),
    );
    if (!signaturePng) {
      throw new BadRequestException(
        'Primero cargá tu firma en "Mi perfil" para poder firmar documentos.',
      );
    }

    const pdf = await this.pdfLoader.load(
      readDocumentPdfBuffer(original),
      original.originalName,
    );
    this.assertPlacement(dto, pdf.getPageCount());

    const signerName = await this.resolveSignerName(Number(actor.id));
    const signedAt = new Date();
    await drawSignatureStamp(pdf, pdf.getPage(dto.page - 1), dto, {
      signaturePng,
      captionLines: buildSignatureCaption(signerName, signedAt),
    });
    const sealed = await this.pdfSeal.seal(pdf, {
      signerName,
      reason: `Firmado electrónicamente por ${signerName}`,
      signedAt,
    });

    const { document: signed } = await this.derivedStorage.store({
      parent: original,
      buffer: sealed.buffer,
      originalName: `${toSafeFileName(original.originalName.replace(/\.pdf$/i, ''))} (firmado).pdf`,
      title: original.title ?? original.originalName,
      pages: pageRange(pdf.getPageCount()),
      clinicalDocumentTypeId: original.clinicalDocumentTypeId,
      documentTypeLabel: original.documentType,
      actorUserId: Number(actor.id),
    });

    const signatureInfo: DocumentSignatureInfo = {
      signerName,
      signedAt: signedAt.toISOString(),
      page: dto.page,
      sha256: sealed.sha256,
      certificateSubject: sealed.certificateSubject,
    };
    const replacedAttachments = await this.markSignedAndReplace(
      original,
      signed,
      signatureInfo,
      Number(actor.id),
    );

    await this.auditService.log({
      action: AuditAction.UPDATE,
      entity: 'Document',
      entityId: signed.id,
      companyId,
      userId: Number(actor.id),
      description: `${signerName} firmó electrónicamente '${original.originalName}' (hoja ${dto.page})`,
      payload: {
        operation: 'sign_document',
        originalDocumentId: original.id,
        signedDocumentId: signed.id,
        sha256: sealed.sha256,
        certificate: sealed.certificateSubject,
        replacedAttachments,
      },
    });

    return {
      originalDocumentId: original.id,
      document: {
        id: signed.id,
        title: signed.title,
        originalName: signed.originalName,
        pageCount: signed.pageCount,
        signedAt,
        signatureInfo,
      },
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
    if (document.signedAt) {
      throw new BadRequestException(
        'Este documento ya está firmado electrónicamente.',
      );
    }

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

  private assertPlacement(dto: SignDocumentDto, pageCount: number): void {
    if (dto.page > pageCount) {
      throw new BadRequestException(
        `El PDF tiene ${pageCount} hojas: no existe la hoja ${dto.page}.`,
      );
    }
    if (
      dto.x + dto.width > 1 + EDGE_TOLERANCE ||
      dto.y + dto.height > 1 + EDGE_TOLERANCE
    ) {
      throw new BadRequestException('La firma debe quedar dentro de la hoja.');
    }
  }

  private async resolveSignerName(userId: number): Promise<string> {
    const user = await this.userModel.findByPk(userId, {
      attributes: ['name', 'lastName'],
    });
    return buildSignerName(user ?? {});
  }

  /** Marca el documento firmado y lo pone en lugar del original en todos los expedientes. */
  private async markSignedAndReplace(
    original: Document,
    signed: Document,
    signatureInfo: DocumentSignatureInfo,
    signerUserId: number,
  ): Promise<number> {
    return this.sequelize.transaction(async (transaction) => {
      await signed.update(
        {
          signedAt: new Date(signatureInfo.signedAt),
          signedByUserId: signerUserId,
          signatureInfo,
          discardedPages: original.discardedPages,
          summary: original.summary,
          extractedData: original.extractedData,
          tags: original.tags,
        },
        { transaction },
      );
      const [replaced] = await this.attachmentModel.update(
        { documentId: signed.id },
        { where: { documentId: original.id }, transaction },
      );
      return replaced;
    });
  }
}
