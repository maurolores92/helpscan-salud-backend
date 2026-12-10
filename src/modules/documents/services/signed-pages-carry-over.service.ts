import { Injectable } from '@nestjs/common';
import { PDFDocument } from 'pdf-lib';
import { PdfSealService } from '../../pdf-seal/services/pdf-seal.service';
import { Document, PageSignature } from '../document.model';
import {
  buildSignatureInfo,
  carryPageSignatures,
  latestSignature,
  SignedPagesPart,
} from '../helpers/page-signatures.helper';

export interface CarriedSignatures {
  buffer: Buffer;
  signatures: PageSignature[];
  seal: { sha256: string; certificateSubject: string } | null;
}

/**
 * Al copiar hojas a un PDF nuevo (separar hojas, generar documentos del expediente), el sello del
 * documento de origen deja de valer. Si alguna hoja copiada está firmada, el PDF nuevo se vuelve a
 * sellar y conserva esas firmas en la posición que ocupan ahora.
 */
@Injectable()
export class SignedPagesCarryOverService {
  constructor(private readonly pdfSeal: PdfSealService) {}

  async sealIfSigned(
    buffer: Buffer,
    parts: SignedPagesPart[],
  ): Promise<CarriedSignatures> {
    const signatures = carryPageSignatures(parts);
    const latest = latestSignature(signatures);
    if (!latest) return { buffer, signatures, seal: null };

    const sealed = await this.pdfSeal.seal(await PDFDocument.load(buffer), {
      signerName: latest.signerName,
      reason: 'Contiene hojas firmadas electrónicamente',
      signedAt: new Date(),
    });
    return {
      buffer: sealed.buffer,
      signatures,
      seal: {
        sha256: sealed.sha256,
        certificateSubject: sealed.certificateSubject,
      },
    };
  }

  /** Registra las firmas trasladadas en el documento recién creado. */
  async apply(document: Document, carried: CarriedSignatures): Promise<void> {
    const latest = latestSignature(carried.signatures);
    if (!latest || !carried.seal) return;

    await document.update({
      signedAt: new Date(latest.signedAt),
      signedByUserId: latest.signerUserId,
      signatureInfo: buildSignatureInfo(carried.signatures, carried.seal),
    });
  }
}
