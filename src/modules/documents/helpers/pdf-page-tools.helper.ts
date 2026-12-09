import { PassThrough } from 'stream';
import { ZipArchive } from 'archiver';
import { PDFDocument } from 'pdf-lib';

/** Carga un PDF para manipular páginas (tolera PDFs con restricciones de edición del escáner). */
export const loadPdfForEditing = (buffer: Buffer): Promise<PDFDocument> =>
  PDFDocument.load(buffer, { ignoreEncryption: true });

/** Arma un PDF nuevo con las páginas indicadas (base 1), en el orden recibido. */
export const extractPdfPages = async (
  source: PDFDocument,
  pages: number[],
): Promise<Buffer> => {
  const target = await PDFDocument.create();
  const copied = await target.copyPages(
    source,
    pages.map((page) => page - 1),
  );
  copied.forEach((page) => target.addPage(page));

  return Buffer.from(await target.save());
};

/** Une varios PDFs en uno solo, respetando el orden del array. */
export const mergePdfBuffers = async (buffers: Buffer[]): Promise<Buffer> => {
  const target = await PDFDocument.create();
  for (const buffer of buffers) {
    const source = await loadPdfForEditing(buffer);
    const copied = await target.copyPages(source, source.getPageIndices());
    copied.forEach((page) => target.addPage(page));
  }

  return Buffer.from(await target.save());
};

/** Comprime archivos en un ZIP en memoria. */
export const zipFiles = (
  files: Array<{ name: string; buffer: Buffer }>,
): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const archive = new ZipArchive({ zlib: { level: 6 } });
    const output = new PassThrough();
    const chunks: Buffer[] = [];

    output.on('data', (chunk: Buffer) => chunks.push(chunk));
    output.on('end', () => resolve(Buffer.concat(chunks)));
    archive.on('error', reject);
    archive.pipe(output);
    files.forEach((file) => archive.append(file.buffer, { name: file.name }));
    void archive.finalize();
  });

/** Valida que las páginas existan en un PDF de `pageCount` hojas. */
export const findOutOfRangePage = (
  pages: number[],
  pageCount: number,
): number | undefined => pages.find((page) => page < 1 || page > pageCount);

/** Nombre de archivo seguro para Windows/macOS/Linux (sin separadores ni caracteres reservados). */
export const toSafeFileName = (value: string, maxLength = 120): string =>
  value
    // Los caracteres de control se eliminan a propósito: son inválidos en nombres de archivo.
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength) || 'documento';

/** Resume una lista de páginas como rangos legibles: [1,2,3,7] → "1-3, 7". */
export const formatPageRanges = (pages: number[]): string => {
  const ranges: string[] = [];
  let start = pages[0];
  let previous = pages[0];

  for (const page of [...pages.slice(1), Number.NaN]) {
    if (page === previous + 1) {
      previous = page;
      continue;
    }
    ranges.push(start === previous ? `${start}` : `${start}-${previous}`);
    start = page;
    previous = page;
  }

  return ranges.join(', ');
};
