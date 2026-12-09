import { PDFDocument } from 'pdf-lib';
import {
  extractPdfPages,
  findOutOfRangePage,
  formatPageRanges,
  loadPdfForEditing,
  mergePdfBuffers,
  toSafeFileName,
  zipFiles,
} from './pdf-page-tools.helper';

/** PDF en memoria cuyas páginas tienen anchos distintos (100, 101, 102...) para identificarlas. */
const buildPdf = async (pageCount: number): Promise<Buffer> => {
  const pdf = await PDFDocument.create();
  for (let index = 0; index < pageCount; index++)
    pdf.addPage([100 + index, 200]);

  return Buffer.from(await pdf.save());
};

const pageWidths = async (buffer: Buffer) =>
  (await PDFDocument.load(buffer)).getPages().map((page) => page.getWidth());

describe('pdf-page-tools', () => {
  it('debe armar un PDF con las hojas pedidas respetando el orden elegido', async () => {
    const source = await loadPdfForEditing(await buildPdf(5));

    const result = await extractPdfPages(source, [4, 1, 2]);

    expect(await pageWidths(result)).toEqual([103, 100, 101]);
  });

  it('debe unir varios PDFs en el orden del array', async () => {
    const first = await buildPdf(2);
    const second = await buildPdf(1);

    const merged = await mergePdfBuffers([second, first]);

    expect(await pageWidths(merged)).toEqual([100, 100, 101]);
  });

  it('debe generar un ZIP válido', async () => {
    const zip = await zipFiles([
      { name: '01 - Autorización.pdf', buffer: await buildPdf(1) },
    ]);

    expect(zip.subarray(0, 2).toString()).toBe('PK');
  });

  it('debe detectar hojas fuera del rango del PDF', () => {
    expect(findOutOfRangePage([1, 3, 9], 5)).toBe(9);
    expect(findOutOfRangePage([1, 5], 5)).toBeUndefined();
  });

  it('debe resumir las hojas como rangos legibles', () => {
    expect(formatPageRanges([1, 2, 3, 7, 9, 10])).toBe('1-3, 7, 9-10');
    expect(formatPageRanges([4])).toBe('4');
  });

  it('debe limpiar caracteres no permitidos en nombres de archivo', () => {
    expect(toSafeFileName('Epicrisis: alta / control?')).toBe(
      'Epicrisis alta control',
    );
    expect(toSafeFileName('   ')).toBe('documento');
  });
});
