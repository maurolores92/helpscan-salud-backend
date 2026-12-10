import {
  PDFDocument,
  PDFFont,
  PDFPage,
  StandardFonts,
  degrees,
  rgb,
} from 'pdf-lib';
import {
  NormalizedRect,
  PageGeometry,
  mapNormalizedRectToPdf,
} from './signature-placement.mapper';

/** Parte inferior del recuadro reservada para la leyenda (el resto es la imagen de la firma). */
export const CAPTION_BAND_RATIO = 0.26;
const CAPTION_COLOR = rgb(0.2, 0.2, 0.2);

export interface SignatureStampContent {
  signaturePng: Buffer;
  captionLines: [string, string];
}

/** Helvetica estándar solo codifica WinAnsi: se descartan los caracteres que no puede dibujar. */
const toWinAnsi = (text: string): string =>
  text.normalize('NFC').replace(/[^\u0020-\u007E\u00A0-\u00FF]/g, '');

const getPageGeometry = (page: PDFPage): PageGeometry => ({
  box: page.getCropBox(),
  rotation: page.getRotation().angle,
});

/** Tamaño de la hoja tal como se ve (con la rotación aplicada), en puntos. */
const getDisplaySize = ({ box, rotation }: PageGeometry) => {
  const turned = Math.abs(Math.round(rotation / 90)) % 2 === 1;
  return turned
    ? { width: box.height, height: box.width }
    : { width: box.width, height: box.height };
};

/** Imagen centrada y contenida dentro del área (sin deformarla). */
const fitImageRect = (
  area: NormalizedRect,
  imageAspect: number,
  display: { width: number; height: number },
): NormalizedRect => {
  const areaWidthPt = area.width * display.width;
  const areaHeightPt = area.height * display.height;
  const widthPt = Math.min(areaWidthPt, areaHeightPt * imageAspect);
  const heightPt = widthPt / imageAspect;
  return {
    x: area.x + (areaWidthPt - widthPt) / 2 / display.width,
    y: area.y + (areaHeightPt - heightPt) / 2 / display.height,
    width: widthPt / display.width,
    height: heightPt / display.height,
  };
};

const drawCaptionLine = (
  page: PDFPage,
  font: PDFFont,
  text: string,
  lineRect: NormalizedRect,
  geometry: PageGeometry,
) => {
  const placement = mapNormalizedRectToPdf(lineRect, geometry);
  const fitWidth =
    placement.width / Math.max(font.widthOfTextAtSize(text, 1), 1);
  const size = Math.max(Math.min(placement.height * 0.8, fitWidth), 3);
  page.drawText(text, {
    x: placement.x,
    y: placement.y,
    size,
    font,
    color: CAPTION_COLOR,
    rotate: degrees(placement.rotate),
  });
};

/** Estampa la imagen de la firma y la leyenda "Firmado electrónicamente por…" en el recuadro elegido. */
export const drawSignatureStamp = async (
  pdf: PDFDocument,
  page: PDFPage,
  rect: NormalizedRect,
  content: SignatureStampContent,
): Promise<void> => {
  const geometry = getPageGeometry(page);
  const display = getDisplaySize(geometry);
  const image = await pdf.embedPng(content.signaturePng);
  const font = await pdf.embedFont(StandardFonts.Helvetica);

  const captionHeight = rect.height * CAPTION_BAND_RATIO;
  const imageArea = { ...rect, height: rect.height - captionHeight };
  const imagePlacement = mapNormalizedRectToPdf(
    fitImageRect(imageArea, image.width / image.height, display),
    geometry,
  );
  page.drawImage(image, {
    x: imagePlacement.x,
    y: imagePlacement.y,
    width: imagePlacement.width,
    height: imagePlacement.height,
    rotate: degrees(imagePlacement.rotate),
  });

  const lineHeight = captionHeight / 2;
  content.captionLines.forEach((line, index) => {
    const lineRect = {
      x: rect.x,
      y: imageArea.y + imageArea.height + index * lineHeight,
      width: rect.width,
      height: lineHeight,
    };
    drawCaptionLine(page, font, toWinAnsi(line), lineRect, geometry);
  });
};
