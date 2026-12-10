/** Rectángulo en proporciones (0 a 1) de la hoja tal como se ve en pantalla, con origen arriba a la izquierda. */
export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Caja visible de la hoja en unidades PDF (sin rotar) y su rotación (`/Rotate`). */
export interface PageGeometry {
  box: { x: number; y: number; width: number; height: number };
  rotation: number;
}

/**
 * Dónde dibujar con pdf-lib para que el contenido se vea derecho en pantalla:
 * `x`/`y` es la esquina de anclaje, `width`/`height` el tamaño visto en pantalla
 * y `rotate` los grados (antihorario) que compensan la rotación de la hoja.
 */
export interface PdfPlacement {
  x: number;
  y: number;
  width: number;
  height: number;
  rotate: number;
}

const normalizeRotation = (rotation: number): 0 | 90 | 180 | 270 =>
  ((((Math.round(rotation / 90) * 90) % 360) + 360) % 360) as
    0 | 90 | 180 | 270;

/** Punto visto en pantalla (u, v en 0-1) → coordenadas PDF, según la rotación de la hoja. */
const toPdfPoint = (u: number, v: number, { box, rotation }: PageGeometry) => {
  const { x, y, width, height } = box;
  switch (normalizeRotation(rotation)) {
    case 90:
      return { x: x + v * width, y: y + u * height };
    case 180:
      return { x: x + (1 - u) * width, y: y + v * height };
    case 270:
      return { x: x + (1 - v) * width, y: y + (1 - u) * height };
    default:
      return { x: x + u * width, y: y + (1 - v) * height };
  }
};

export const mapNormalizedRectToPdf = (
  rect: NormalizedRect,
  page: PageGeometry,
): PdfPlacement => {
  const a = toPdfPoint(rect.x, rect.y, page);
  const b = toPdfPoint(rect.x + rect.width, rect.y + rect.height, page);
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  const spanX = maxX - minX;
  const spanY = maxY - minY;

  switch (normalizeRotation(page.rotation)) {
    case 90:
      return { x: maxX, y: minY, width: spanY, height: spanX, rotate: 90 };
    case 180:
      return { x: maxX, y: maxY, width: spanX, height: spanY, rotate: 180 };
    case 270:
      return { x: minX, y: maxY, width: spanY, height: spanX, rotate: 270 };
    default:
      return { x: minX, y: minY, width: spanX, height: spanY, rotate: 0 };
  }
};
