import { Injectable } from '@nestjs/common';
import { PDFDocument } from 'pdf-lib';
import { PdfSealService } from '../../pdf-seal/services/pdf-seal.service';
import { Document } from '../document.model';

export interface SealedSegment {
  buffer: Buffer;
  sha256: string | null;
  certificateSubject: string | null;
}

/**
 * Al separar un lote firmado, el sello del lote deja de valer en cada parte (el PDF cambió).
 * Cada parte se vuelve a sellar y hereda los datos de la firma original, para que siga
 * figurando como firmada y bloqueada.
 */
@Injectable()
export class SignedSplitSealerService {
  constructor(private readonly pdfSeal: PdfSealService) {}

  async sealSegment(parent: Document, buffer: Buffer): Promise<SealedSegment> {
    const info = parent.signatureInfo;
    if (!parent.signedAt || !info) {
      return { buffer, sha256: null, certificateSubject: null };
    }

    const segment = await PDFDocument.load(buffer);
    const sealed = await this.pdfSeal.seal(segment, {
      signerName: info.signerName,
      reason: `Separado de un documento firmado electrónicamente por ${info.signerName}`,
      signedAt: new Date(),
    });
    return sealed;
  }

  /** Copia la firma del lote a la parte recién creada (con la huella del PDF de la parte). */
  async inheritSignature(
    parent: Document,
    child: Document,
    segment: SealedSegment,
  ): Promise<void> {
    if (!parent.signedAt || !parent.signatureInfo || !segment.sha256) return;

    await child.update({
      signedAt: parent.signedAt,
      signedByUserId: parent.signedByUserId,
      signatureInfo: {
        ...parent.signatureInfo,
        sha256: segment.sha256,
        certificateSubject:
          segment.certificateSubject ?? parent.signatureInfo.certificateSubject,
        inheritedFromDocumentId: parent.id,
      },
    });
  }
}
