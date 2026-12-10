import { Module } from '@nestjs/common';
import { PdfSealService } from './services/pdf-seal.service';
import { PlatformSealCertificateService } from './services/platform-seal-certificate.service';

/** Sellado electrónico (PAdES) de PDFs con el certificado de la plataforma. Sin dependencias de dominio. */
@Module({
  providers: [PlatformSealCertificateService, PdfSealService],
  exports: [PdfSealService],
})
export class PdfSealModule {}
