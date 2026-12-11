import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { existsSync, unlinkSync } from 'fs';
import { Sequelize } from 'sequelize-typescript';
import { resolveSafeStorageFilePath } from '../../../common/utils/storage-path.util';
import { writeEncryptedVaultFile } from '../../../common/utils/vault-crypto.util';
import { CaseFileDocument } from '../../case-files/models/case-file-document.model';
import {
  Document,
  DocumentSignatureInfo,
} from '../../documents/document.model';
import { prepareTenantPdfStorageTarget } from '../../documents/helpers/document-storage.helper';
import { toSafeFileName } from '../../documents/helpers/pdf-page-tools.helper';
import { DocumentDerivedStorageService } from '../../documents/services/document-derived-storage.service';

export interface SignedVersion {
  buffer: Buffer;
  signatureInfo: DocumentSignatureInfo;
  signedByUserId: number;
}

const pageRange = (count: number) =>
  Array.from({ length: count }, (_, index) => index + 1);

/**
 * Guarda el PDF firmado. La primera firma crea la copia "(firmado)" y la pone en lugar del original
 * en los expedientes (el original se conserva). Las firmas siguientes reemplazan el archivo de esa
 * misma copia, que mantiene su id.
 */
@Injectable()
export class SignedDocumentWriterService {
  private readonly logger = new Logger(SignedDocumentWriterService.name);

  constructor(
    @InjectModel(CaseFileDocument)
    private readonly attachmentModel: typeof CaseFileDocument,
    private readonly sequelize: Sequelize,
    private readonly derivedStorage: DocumentDerivedStorageService,
  ) {}

  async createSignedCopy(
    original: Document,
    version: SignedVersion,
    pageCount: number,
  ): Promise<{ document: Document; replacedAttachments: number }> {
    const { document: signed } = await this.derivedStorage.store({
      parent: original,
      buffer: version.buffer,
      originalName: `${toSafeFileName(original.originalName.replace(/\.pdf$/i, ''))} (firmado).pdf`,
      title: original.title ?? original.originalName,
      pages: pageRange(pageCount),
      clinicalDocumentTypeId: original.clinicalDocumentTypeId,
      documentTypeLabel: original.documentType,
      actorUserId: version.signedByUserId,
    });

    const replacedAttachments = await this.sequelize.transaction(
      async (transaction) => {
        await signed.update(
          {
            ...this.signatureFields(version),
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
      },
    );
    return { document: signed, replacedAttachments };
  }

  async replaceSignedFile(
    document: Document,
    version: SignedVersion,
  ): Promise<Document> {
    const { buffer } = version;
    const target = prepareTenantPdfStorageTarget(document.companyId, {
      originalname: document.originalName,
      mimetype: 'application/pdf',
      buffer,
      size: buffer.length,
    } as Express.Multer.File);
    writeEncryptedVaultFile(
      target.fullPhysicalPath,
      buffer,
      document.companyId,
    );
    const previousPath = resolveSafeStorageFilePath(
      document.filePath,
      document.companyId,
      document.fileName,
    );

    await document.update({
      fileName: target.physicalFileName,
      filePath: target.relativePath,
      fileSize: buffer.length,
      fileHash: target.fileHash,
      ...this.signatureFields(version),
    });
    this.removeFile(previousPath);
    return document;
  }

  /** Expedientes en los que está adjunto el documento (para vincular la firma a sus historiales). */
  async findCaseFileIds(documentId: number): Promise<number[]> {
    const attachments = await this.attachmentModel.findAll({
      where: { documentId },
      attributes: ['caseFileId'],
    });
    return [...new Set(attachments.map((item) => item.caseFileId))];
  }

  private signatureFields(version: SignedVersion) {
    return {
      signedAt: new Date(version.signatureInfo.signedAt),
      signedByUserId: version.signedByUserId,
      signatureInfo: version.signatureInfo,
    };
  }

  private removeFile(path: string): void {
    if (!existsSync(path)) return;
    try {
      unlinkSync(path);
    } catch (error) {
      this.logger.warn(
        `No se pudo eliminar la versión anterior ${path}: ${(error as Error).message}`,
      );
    }
  }
}
