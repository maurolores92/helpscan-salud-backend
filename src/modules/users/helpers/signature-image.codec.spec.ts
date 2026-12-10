import { BadRequestException } from '@nestjs/common';
import {
  MAX_SIGNATURE_BYTES,
  decodeSignatureDataUrl,
  encodeSignatureDataUrl,
} from './signature-image.codec';

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const fakePng = (size = 64): Buffer =>
  Buffer.concat([PNG_MAGIC, Buffer.alloc(size - PNG_MAGIC.length, 1)]);

describe('signature-image.codec', () => {
  it('debe devolver el mismo PNG que se codificó', () => {
    const png = fakePng();

    const decoded = decodeSignatureDataUrl(encodeSignatureDataUrl(png));

    expect(decoded.equals(png)).toBe(true);
  });

  it('debe rechazar imágenes que no son PNG', () => {
    const dataUrl = `data:image/jpeg;base64,${fakePng().toString('base64')}`;

    const act = () => decodeSignatureDataUrl(dataUrl);

    expect(act).toThrow(BadRequestException);
  });

  it('debe rechazar un data URL PNG cuyo contenido no es un PNG', () => {
    const dataUrl = `data:image/png;base64,${Buffer.from('<svg/>').toString('base64')}`;

    const act = () => decodeSignatureDataUrl(dataUrl);

    expect(act).toThrow('La imagen de la firma está dañada.');
  });

  it('debe rechazar firmas que superan el tamaño máximo', () => {
    const dataUrl = encodeSignatureDataUrl(fakePng(MAX_SIGNATURE_BYTES + 1));

    const act = () => decodeSignatureDataUrl(dataUrl);

    expect(act).toThrow('La imagen de la firma supera los 512 KB.');
  });
});
