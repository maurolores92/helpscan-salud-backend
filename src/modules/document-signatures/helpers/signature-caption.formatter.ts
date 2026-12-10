const ARGENTINA_TIME_ZONE = 'America/Argentina/Buenos_Aires';

/** "10/12/2026 14:32" en hora de Argentina, independiente de la zona horaria del servidor. */
export const formatSignatureDate = (date: Date): string => {
  const parts = new Intl.DateTimeFormat('es-AR', {
    timeZone: ARGENTINA_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? '';

  return `${part('day')}/${part('month')}/${part('year')} ${part('hour')}:${part('minute')}`;
};

export const buildSignerName = (user: {
  name?: string | null;
  lastName?: string | null;
}): string =>
  [user.name, user.lastName]
    .map((value) => value?.trim())
    .filter(Boolean)
    .join(' ') || 'Usuario';

/** Leyenda de dos líneas que acompaña la firma estampada. */
export const buildSignatureCaption = (
  signerName: string,
  signedAt: Date,
): [string, string] => [
  `Firmado electrónicamente por ${signerName}`,
  `${formatSignatureDate(signedAt)} · HelpScan Salud`,
];
