import {
  buildSignatureCaption,
  buildSignerName,
  formatSignatureDate,
} from './signature-caption.formatter';

describe('signature-caption.formatter', () => {
  it('debe formatear la fecha en hora de Argentina', () => {
    const utcDate = new Date('2026-12-10T17:32:00Z');

    const formatted = formatSignatureDate(utcDate);

    expect(formatted).toBe('10/12/2026 14:32');
  });

  it('debe armar el nombre completo ignorando partes vacías', () => {
    const user = { name: ' Ana ', lastName: null };

    const name = buildSignerName(user);

    expect(name).toBe('Ana');
  });

  it('debe armar la leyenda de dos líneas con firmante y fecha', () => {
    const signedAt = new Date('2026-12-10T17:32:00Z');

    const caption = buildSignatureCaption('Ana Pérez', signedAt);

    expect(caption).toEqual([
      'Firmado electrónicamente por Ana Pérez',
      '10/12/2026 14:32 · HelpScan Salud',
    ]);
  });
});
