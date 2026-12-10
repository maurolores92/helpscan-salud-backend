import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { PDFDocument } from 'pdf-lib';
import { pdflibAddPlaceholder } from '@signpdf/placeholder-pdf-lib';
import { verifyLastPadesSignature } from '../helpers/testing/pades-signature.verifier';
import { PdfSealService } from './pdf-seal.service';
import { PlatformSealCertificateService } from './platform-seal-certificate.service';

const buildPdf = async (pages = 2): Promise<PDFDocument> => {
  const pdf = await PDFDocument.create();
  for (let index = 0; index < pages; index++) pdf.addPage([300, 400]);
  return pdf;
};

const sealRequest = {
  signerName: 'Ana Pérez',
  reason: 'Firmado electrónicamente por Ana Pérez',
  signedAt: new Date('2026-12-10T17:32:00Z'),
};

describe('PdfSealService', () => {
  const previousRoot = process.env.STORAGE_ROOT_PATH;
  let storageRoot: string;
  let service: PdfSealService;

  beforeAll(() => {
    storageRoot = mkdtempSync(join(tmpdir(), 'pdf-seal-spec-'));
    process.env.STORAGE_ROOT_PATH = storageRoot;
    service = new PdfSealService(new PlatformSealCertificateService());
  });

  afterAll(() => {
    process.env.STORAGE_ROOT_PATH = previousRoot;
    rmSync(storageRoot, { recursive: true, force: true });
  });

  it('debe sellar el PDF con una firma que valida y cubre todo el archivo', async () => {
    const pdf = await buildPdf();

    const sealed = await service.seal(pdf, sealRequest);

    const verification = verifyLastPadesSignature(sealed.buffer);
    expect(verification).toMatchObject({
      digestMatches: true,
      signatureValid: true,
      coversWholeFile: true,
      signerCommonName: 'HelpScan Salud - Sello de plataforma',
    });
    expect(sealed.certificateSubject).toBe(
      'HelpScan Salud - Sello de plataforma, HelpScan Salud',
    );
  });

  it('debe detectar que el PDF sellado fue alterado', async () => {
    const sealed = await service.seal(await buildPdf(), sealRequest);
    const tampered = Buffer.from(sealed.buffer);
    tampered[20] = tampered[20] === 0x41 ? 0x42 : 0x41;

    const verification = verifyLastPadesSignature(tampered);

    expect(verification.digestMatches).toBe(false);
  });

  it('debe reemplazar las firmas previas del PDF por un único sello', async () => {
    const previouslySigned = await buildPdf();
    pdflibAddPlaceholder({
      pdfDoc: previouslySigned,
      reason: 'Otra',
      contactInfo: '',
      name: 'Otro',
      location: '',
    });
    const reloaded = await PDFDocument.load(
      await previouslySigned.save({ useObjectStreams: false }),
    );

    const sealed = await service.seal(reloaded, sealRequest);

    expect(verifyLastPadesSignature(sealed.buffer).signatureCount).toBe(1);
  });

  it('debe reutilizar el mismo certificado generado entre reinicios', async () => {
    const first = new PlatformSealCertificateService().getCertificate();

    const second = new PlatformSealCertificateService().getCertificate();

    expect(second.p12.equals(first.p12)).toBe(true);
  });
});
