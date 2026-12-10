import { mapNormalizedRectToPdf } from './signature-placement.mapper';

const A4 = { x: 0, y: 0, width: 600, height: 800 };
const topLeftQuarter = { x: 0, y: 0, width: 0.5, height: 0.25 };

describe('mapNormalizedRectToPdf', () => {
  it('debe invertir el eje vertical en una hoja sin rotar', () => {
    const page = { box: A4, rotation: 0 };

    const placement = mapNormalizedRectToPdf(topLeftQuarter, page);

    expect(placement).toEqual({
      x: 0,
      y: 600,
      width: 300,
      height: 200,
      rotate: 0,
    });
  });

  it('debe respetar el desplazamiento de la caja visible', () => {
    const page = {
      box: { x: 50, y: 100, width: 600, height: 800 },
      rotation: 0,
    };

    const placement = mapNormalizedRectToPdf(
      { x: 0.5, y: 0.5, width: 0.5, height: 0.5 },
      page,
    );

    expect(placement).toEqual({
      x: 350,
      y: 100,
      width: 300,
      height: 400,
      rotate: 0,
    });
  });

  it('debe ubicar y rotar la firma en una hoja girada 90°', () => {
    const page = { box: A4, rotation: 90 };

    const placement = mapNormalizedRectToPdf(topLeftQuarter, page);

    // En pantalla la hoja mide 800 × 600: el recuadro visto es de 400 × 150.
    expect(placement).toEqual({
      x: 150,
      y: 0,
      width: 400,
      height: 150,
      rotate: 90,
    });
  });

  it('debe ubicar la firma en la esquina opuesta en una hoja girada 180°', () => {
    const page = { box: A4, rotation: 180 };

    const placement = mapNormalizedRectToPdf(topLeftQuarter, page);

    expect(placement).toEqual({
      x: 600,
      y: 200,
      width: 300,
      height: 200,
      rotate: 180,
    });
  });

  it('debe ubicar y rotar la firma en una hoja girada 270°', () => {
    const page = { box: A4, rotation: -90 };

    const placement = mapNormalizedRectToPdf(topLeftQuarter, page);

    expect(placement).toEqual({
      x: 450,
      y: 800,
      width: 400,
      height: 150,
      rotate: 270,
    });
  });
});
