import { inflateSync } from 'zlib';
import {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFObject,
  PDFRawStream,
  PDFRef,
} from 'pdf-lib';

/** Flujos de contenido de una hoja (puede ser uno solo o un arreglo de referencias). */
const pageContentStreams = (
  pdf: PDFDocument,
  contents: PDFObject | undefined,
): PDFRawStream[] => {
  const resolved =
    contents instanceof PDFRef ? pdf.context.lookup(contents) : contents;
  if (resolved instanceof PDFRawStream) return [resolved];
  if (!(resolved instanceof PDFArray)) return [];

  return resolved
    .asArray()
    .map((item) => (item instanceof PDFRef ? pdf.context.lookup(item) : item))
    .filter((item): item is PDFRawStream => item instanceof PDFRawStream);
};

const isFlateEncoded = (stream: PDFRawStream): boolean => {
  const filter = stream.dict.get(PDFName.of('Filter'));
  if (filter instanceof PDFName) return filter === PDFName.of('FlateDecode');
  if (filter instanceof PDFArray)
    return filter.asArray().some((item) => item === PDFName.of('FlateDecode'));

  return false;
};

/** Un contenido sin comprimir es texto (operadores PDF); si es mayormente binario, quedó cifrado. */
const BINARY_RATIO_LIMIT = 0.3;
/** Las imágenes en línea (`BI … ID … EI`) llevan binario legítimo dentro del contenido. */
const INLINE_IMAGE_MARKER = /\bID\b/;

const looksLikeOperators = (stream: PDFRawStream): boolean => {
  const bytes = stream.contents;
  if (!bytes.length) return true;
  if (INLINE_IMAGE_MARKER.test(Buffer.from(bytes).toString('latin1')))
    return true;
  const binary = bytes.filter(
    (byte) =>
      byte > 126 || (byte < 32 && byte !== 9 && byte !== 10 && byte !== 13),
  ).length;

  return binary / bytes.length <= BINARY_RATIO_LIMIT;
};

const isReadable = (stream: PDFRawStream): boolean => {
  if (isFlateEncoded(stream)) return canInflate(stream);
  // Con otros filtros (imágenes, etc.) no se puede juzgar sin decodificar: se asume legible.
  return stream.dict.has(PDFName.of('Filter')) || looksLikeOperators(stream);
};

const canInflate = (stream: PDFRawStream): boolean => {
  try {
    inflateSync(stream.contents);
    return true;
  } catch {
    return false;
  }
};

/**
 * Hojas (base 1) cuyo contenido comprimido no se puede leer. Es la marca de un PDF armado copiando
 * hojas de un original protegido sin descifrarlo: en cualquier visor esas hojas se ven en blanco.
 */
export const findUnreadablePages = (pdf: PDFDocument): number[] =>
  pdf
    .getPages()
    .map((page, index) => ({
      page: index + 1,
      streams: pageContentStreams(pdf, page.node.get(PDFName.of('Contents'))),
    }))
    .filter(({ streams }) => streams.some((stream) => !isReadable(stream)))
    .map(({ page }) => page);
