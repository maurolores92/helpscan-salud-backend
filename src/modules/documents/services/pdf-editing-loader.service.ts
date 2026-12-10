import {
  Injectable,
  Logger,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PDFDocument } from 'pdf-lib';
import { isEncryptedPdfError } from '../helpers/pdf-encryption.helper';
import {
  decryptPdfLocally,
  PdfPasswordRequiredError,
} from '../helpers/pdf-local-decryptor';
import { PdfUnlockClient } from './pdf-unlock.client';

/**
 * Abre PDFs para separar, unir o firmar hojas. Si el PDF está protegido (por ejemplo, documentos
 * firmados con permisos restringidos), trabaja sobre una copia desbloqueada: si no, las hojas
 * generadas saldrían en blanco. El desbloqueo se hace en el backend; el microservicio de PDFs
 * queda solo como respaldo. Los PDFs sin protección no pasan por el desbloqueo.
 */
@Injectable()
export class PdfEditingLoaderService {
  private readonly logger = new Logger(PdfEditingLoaderService.name);

  constructor(private readonly unlockClient: PdfUnlockClient) {}

  async load(buffer: Buffer, fileName: string): Promise<PDFDocument> {
    return PDFDocument.load(await this.prepare(buffer, fileName));
  }

  /** El mismo PDF listo para operar con pdf-lib: sin cambios si no está protegido. */
  async prepare(buffer: Buffer, fileName: string): Promise<Buffer> {
    try {
      await PDFDocument.load(buffer);
      return buffer;
    } catch (error) {
      if (!isEncryptedPdfError(error)) throw error;
    }

    return this.unlock(buffer, fileName);
  }

  private async unlock(buffer: Buffer, fileName: string): Promise<Buffer> {
    try {
      const unlocked = await decryptPdfLocally(buffer);
      this.logger.log(`PDF protegido desbloqueado para operar: '${fileName}'`);
      return unlocked;
    } catch (error) {
      if (error instanceof PdfPasswordRequiredError) {
        throw new UnprocessableEntityException(
          `El PDF '${fileName}' pide contraseña para abrirse: cargá una versión sin contraseña.`,
        );
      }
      this.logger.warn(
        `No se pudo desbloquear '${fileName}' en el backend (${(error as Error).message}): se prueba con el servicio de PDFs.`,
      );
    }

    return this.unlockClient.unlock(buffer, fileName);
  }
}
