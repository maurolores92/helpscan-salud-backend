import { Injectable } from '@nestjs/common';
import { PDFDocument } from 'pdf-lib';
import { isEncryptedPdfError } from '../helpers/pdf-encryption.helper';
import { PdfUnlockClient } from './pdf-unlock.client';

/**
 * Abre PDFs para separar o unir hojas. Si el PDF está protegido (por ejemplo, documentos firmados
 * con permisos restringidos), trabaja sobre una copia desbloqueada: si no, las hojas generadas
 * saldrían en blanco. Los PDFs sin protección no pasan por el desbloqueo.
 */
@Injectable()
export class PdfEditingLoaderService {
  constructor(private readonly unlockClient: PdfUnlockClient) {}

  async load(buffer: Buffer, fileName: string): Promise<PDFDocument> {
    try {
      return await PDFDocument.load(buffer);
    } catch (error) {
      if (!isEncryptedPdfError(error)) throw error;
    }

    return PDFDocument.load(await this.unlockClient.unlock(buffer, fileName));
  }

  /** El mismo PDF listo para operar con pdf-lib: sin cambios si no está protegido. */
  async prepare(buffer: Buffer, fileName: string): Promise<Buffer> {
    try {
      await PDFDocument.load(buffer);
      return buffer;
    } catch (error) {
      if (!isEncryptedPdfError(error)) throw error;
    }

    return this.unlockClient.unlock(buffer, fileName);
  }
}
