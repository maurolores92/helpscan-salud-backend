import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  getOcrBaseUrl,
  resolveCandidateUrls,
} from '../helpers/ocr-service-url.helper';

const UNLOCK_TIMEOUT_MS = 2 * 60_000;

const UNAVAILABLE_MESSAGE =
  'Este PDF está protegido y no se pudo procesar: el servicio de PDFs no responde. Intentá de nuevo en unos minutos.';

/** Respuesta del microservicio para un PDF con contraseña de apertura. */
class PasswordRequiredResponse extends Error {}

/**
 * Cliente del endpoint `/pdf/unlock` del microservicio Python (PyMuPDF): devuelve una copia del PDF
 * sin protección para poder separar y unir sus hojas. El archivo original no se modifica.
 */
@Injectable()
export class PdfUnlockClient {
  private readonly logger = new Logger(PdfUnlockClient.name);

  async unlock(buffer: Buffer, fileName: string): Promise<Buffer> {
    const baseUrl = getOcrBaseUrl();
    if (!baseUrl) {
      this.logger.error(
        `'${fileName}' está protegido y OCR_SERVICE_URL no está configurada: no se puede desbloquear.`,
      );
      throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE);
    }

    for (const candidate of resolveCandidateUrls(baseUrl)) {
      const unlocked = await this.request(candidate, buffer, fileName);
      if (unlocked) return unlocked;
    }

    this.logger.error(
      `No se pudo desbloquear '${fileName}': servicio de PDFs no disponible.`,
    );
    throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE);
  }

  /** Devuelve el PDF desbloqueado, o null si el servicio no respondió bien (se prueba el siguiente candidato). */
  private async request(
    baseUrl: string,
    buffer: Buffer,
    fileName: string,
  ): Promise<Buffer | null> {
    const formData = new FormData();
    formData.append(
      'file',
      new Blob([new Uint8Array(buffer)], { type: 'application/pdf' }),
      fileName,
    );
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), UNLOCK_TIMEOUT_MS);

    try {
      const response = await fetch(`${baseUrl}/pdf/unlock`, {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });
      if (response.status === 422) throw new PasswordRequiredResponse();
      if (!response.ok) {
        this.logger.warn(
          `Desbloqueo de PDF en ${baseUrl} respondió HTTP ${response.status}`,
        );
        return null;
      }
      this.logger.log(`PDF protegido desbloqueado para operar: '${fileName}'`);

      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (error instanceof PasswordRequiredResponse) {
        throw new UnprocessableEntityException(
          `El PDF '${fileName}' pide contraseña para abrirse: cargá una versión sin contraseña.`,
        );
      }
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }
}
