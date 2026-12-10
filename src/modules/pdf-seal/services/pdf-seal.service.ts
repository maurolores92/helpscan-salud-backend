import { Injectable } from '@nestjs/common';
import { createHash } from 'crypto';
import type { PDFDocument } from 'pdf-lib';
import { pdflibAddPlaceholder } from '@signpdf/placeholder-pdf-lib';
import { P12Signer } from '@signpdf/signer-p12';
import signpdf from '@signpdf/signpdf';
import { SUBFILTER_ETSI_CADES_DETACHED } from '@signpdf/utils';
import { removeExistingSignatureFields } from '../helpers/signature-fields.cleaner';
import { PlatformSealCertificateService } from './platform-seal-certificate.service';

/** Espacio reservado para la firma CMS: alcanza para un certificado con su cadena de emisores. */
const SIGNATURE_LENGTH = 16384;
const SEAL_LOCATION = 'HelpScan Salud';

export interface SealRequest {
  signerName: string;
  reason: string;
  signedAt: Date;
}

export interface SealedPdf {
  buffer: Buffer;
  sha256: string;
  certificateSubject: string;
}

/**
 * Sella un PDF con firma electrónica PAdES (ETSI.CAdES.detached) usando el certificado
 * de la plataforma: los lectores de PDF muestran el sello y lo marcan inválido si el archivo cambia.
 */
@Injectable()
export class PdfSealService {
  constructor(private readonly certificates: PlatformSealCertificateService) {}

  async seal(pdf: PDFDocument, request: SealRequest): Promise<SealedPdf> {
    const certificate = this.certificates.getCertificate();
    removeExistingSignatureFields(pdf);
    pdflibAddPlaceholder({
      pdfDoc: pdf,
      reason: request.reason,
      contactInfo: '',
      name: request.signerName,
      location: SEAL_LOCATION,
      signingTime: request.signedAt,
      signatureLength: SIGNATURE_LENGTH,
      subFilter: SUBFILTER_ETSI_CADES_DETACHED,
      appName: SEAL_LOCATION,
    });

    // Sin object streams: signpdf necesita ubicar el placeholder /ByteRange en texto plano.
    const withPlaceholder = Buffer.from(
      await pdf.save({ useObjectStreams: false }),
    );
    const signer = new P12Signer(certificate.p12, {
      passphrase: certificate.passphrase,
    });
    const buffer = await signpdf.sign(
      withPlaceholder,
      signer,
      request.signedAt,
    );

    return {
      buffer,
      sha256: createHash('sha256').update(buffer).digest('hex'),
      certificateSubject: certificate.subject,
    };
  }
}
