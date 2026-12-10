import { BadRequestException } from '@nestjs/common';

const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Tamaño máximo del PNG de una firma (una firma dibujada pesa entre 5 y 60 KB). */
export const MAX_SIGNATURE_BYTES = 512 * 1024;

/** Longitud máxima del data URL que acepta el DTO (base64 agrega ~33 %). */
export const MAX_SIGNATURE_DATA_URL_LENGTH =
  PNG_DATA_URL_PREFIX.length + Math.ceil((MAX_SIGNATURE_BYTES * 4) / 3) + 4;

const isPng = (buffer: Buffer): boolean =>
  buffer.length > PNG_MAGIC.length &&
  buffer.subarray(0, PNG_MAGIC.length).equals(PNG_MAGIC);

/**
 * Convierte el data URL que envía el navegador en el PNG de la firma,
 * rechazando cualquier otro formato o un archivo demasiado grande.
 */
export const decodeSignatureDataUrl = (dataUrl: string): Buffer => {
  if (!dataUrl.startsWith(PNG_DATA_URL_PREFIX)) {
    throw new BadRequestException('La firma debe ser una imagen PNG.');
  }

  const png = Buffer.from(dataUrl.slice(PNG_DATA_URL_PREFIX.length), 'base64');
  if (!isPng(png)) {
    throw new BadRequestException('La imagen de la firma está dañada.');
  }
  if (png.length > MAX_SIGNATURE_BYTES) {
    throw new BadRequestException('La imagen de la firma supera los 512 KB.');
  }
  return png;
};

export const encodeSignatureDataUrl = (png: Buffer): string =>
  `${PNG_DATA_URL_PREFIX}${png.toString('base64')}`;
