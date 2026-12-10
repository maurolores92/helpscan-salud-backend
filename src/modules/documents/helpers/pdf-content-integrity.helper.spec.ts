import { PDFDocument, PDFName } from 'pdf-lib';
import { findUnreadablePages } from './pdf-content-integrity.helper';

/** Hoja cuyo contenido dice estar comprimido pero son bytes ilegibles (como uno cifrado copiado sin descifrar). */
const addUnreadablePage = (pdf: PDFDocument) => {
  const page = pdf.addPage([100, 200]);
  const garbage = pdf.context.stream(
    Uint8Array.from([0x8f, 0x12, 0xa4, 0x77, 0x01, 0xfe]),
    {
      Filter: 'FlateDecode',
    },
  );
  page.node.set(PDFName.of('Contents'), pdf.context.register(garbage));
};

/** Hoja con contenido sin comprimir pero binario (cifrado copiado sin descifrar). */
const addEncryptedUncompressedPage = (pdf: PDFDocument) => {
  const page = pdf.addPage([100, 200]);
  const bytes = Uint8Array.from(
    { length: 64 },
    (_, index) => (index * 97 + 131) % 256,
  );
  page.node.set(
    PDFName.of('Contents'),
    pdf.context.register(pdf.context.stream(bytes)),
  );
};

describe('findUnreadablePages', () => {
  it('debe detectar las hojas con contenido ilegible', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([100, 200]).drawText('Hoja legible');
    addUnreadablePage(pdf);

    const result = findUnreadablePages(
      await PDFDocument.load(await pdf.save()),
    );

    expect(result).toEqual([2]);
  });

  it('debe detectar contenido sin comprimir que quedó cifrado', async () => {
    const pdf = await PDFDocument.create();
    addEncryptedUncompressedPage(pdf);

    const result = findUnreadablePages(
      await PDFDocument.load(await pdf.save()),
    );

    expect(result).toEqual([1]);
  });

  it('no debe marcar hojas de un PDF sano', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([100, 200]).drawText('Hoja 1');
    pdf.addPage([100, 200]).drawText('Hoja 2');

    const result = findUnreadablePages(
      await PDFDocument.load(await pdf.save()),
    );

    expect(result).toEqual([]);
  });
});
