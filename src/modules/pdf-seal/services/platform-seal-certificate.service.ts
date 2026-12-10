import { Injectable, Logger } from '@nestjs/common';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { readEnv } from '../../../config/env-resolver';
import {
  getStorageRootPath,
  safeEnsureDir,
} from '../../../common/utils/storage-path.util';
import {
  decryptVaultBuffer,
  encryptVaultBuffer,
} from '../../../common/utils/vault-crypto.util';
import {
  generateSelfSignedSealP12,
  readP12CertificateSubject,
} from '../helpers/self-signed-seal-certificate';

export interface SealCertificate {
  p12: Buffer;
  passphrase: string;
  subject: string;
}

/** Clave de cifrado en reposo del certificado generado (no pertenece a ninguna compañía). */
const PLATFORM_VAULT_ID = 0;
const GENERATED_P12_PASSPHRASE = 'helpscan-platform-seal';
const GENERATED_P12_FILE = 'document-seal.p12.enc';

/**
 * Certificado con el que la plataforma sella los PDFs firmados.
 * - Si se configura `DOCUMENT_SEAL_P12_PATH` (+ `DOCUMENT_SEAL_P12_PASSWORD`), usa ese PKCS#12
 *   (por ejemplo, uno emitido por un certificador licenciado).
 * - Si no, genera una sola vez un certificado autofirmado y lo guarda cifrado en `platform/`.
 */
@Injectable()
export class PlatformSealCertificateService {
  private readonly logger = new Logger(PlatformSealCertificateService.name);
  private certificate: SealCertificate | null = null;

  getCertificate(): SealCertificate {
    this.certificate ??= this.loadConfigured() ?? this.loadOrCreateGenerated();
    return this.certificate;
  }

  private loadConfigured(): SealCertificate | null {
    const path = readEnv('DOCUMENT_SEAL_P12_PATH');
    if (!path) return null;

    const passphrase = readEnv('DOCUMENT_SEAL_P12_PASSWORD') ?? '';
    const p12 = readFileSync(path);
    const subject = readP12CertificateSubject(p12, passphrase);
    this.logger.log(
      `Sello de documentos con el certificado configurado: ${subject}`,
    );
    return { p12, passphrase, subject };
  }

  private loadOrCreateGenerated(): SealCertificate {
    const directory = join(getStorageRootPath(), 'platform');
    safeEnsureDir(directory);
    const filePath = join(directory, GENERATED_P12_FILE);

    if (!existsSync(filePath)) {
      const generated = generateSelfSignedSealP12(GENERATED_P12_PASSPHRASE);
      writeFileSync(filePath, encryptVaultBuffer(generated, PLATFORM_VAULT_ID));
      this.logger.warn(
        'Se generó un certificado autofirmado para sellar documentos. Para firma digital con validez legal configurá DOCUMENT_SEAL_P12_PATH.',
      );
    }

    const p12 = decryptVaultBuffer(readFileSync(filePath), PLATFORM_VAULT_ID);
    const subject = readP12CertificateSubject(p12, GENERATED_P12_PASSPHRASE);
    return { p12, passphrase: GENERATED_P12_PASSPHRASE, subject };
  }
}
