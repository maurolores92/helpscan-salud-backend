import type { DocumentSignatureInfo, PageSignature } from '../document.model';
import {
  buildSignatureInfo,
  carryPageSignatures,
  getPageSignatures,
} from './page-signatures.helper';

const signature = (
  page: number,
  signedAt = '2026-12-10T12:00:00.000Z',
): PageSignature => ({
  page,
  signerName: 'Ana Pérez',
  signerUserId: 7,
  signedAt,
});

const infoWith = (pages: PageSignature[]): DocumentSignatureInfo => ({
  signerName: 'Ana Pérez',
  signedAt: '2026-12-10T12:00:00.000Z',
  pages,
  sha256: 'abc',
  certificateSubject: 'HelpScan',
});

describe('page-signatures.helper', () => {
  it('debe convertir la firma única anterior en una firma de hoja', () => {
    // Arrange
    const legacy = {
      signerName: 'Ana Pérez',
      signedAt: '2026-12-10T12:00:00.000Z',
      page: 3,
      sha256: 'abc',
      certificateSubject: 'HelpScan',
    };

    // Act
    const result = getPageSignatures(legacy);

    // Assert
    expect(result).toEqual([
      {
        page: 3,
        signerName: 'Ana Pérez',
        signerUserId: null,
        signedAt: legacy.signedAt,
      },
    ]);
  });

  it('debe devolver una lista vacía si el documento no está firmado', () => {
    expect(getPageSignatures(null)).toEqual([]);
  });

  it('debe llevar cada firma a la posición de su hoja en el PDF nuevo', () => {
    // Arrange
    const first = {
      id: 1,
      signatureInfo: infoWith([signature(2), signature(5)]),
    };
    const second = { id: 2, signatureInfo: infoWith([signature(1)]) };

    // Act
    const result = carryPageSignatures([
      { document: first, pages: [5, 3] },
      { document: second, pages: [1] },
    ]);

    // Assert
    expect(
      result.map((item) => [item.page, item.inheritedFromDocumentId]),
    ).toEqual([
      [1, 1],
      [3, 2],
    ]);
  });

  it('debe omitir las hojas firmadas que no se copian', () => {
    const source = { id: 1, signatureInfo: infoWith([signature(4)]) };

    expect(carryPageSignatures([{ document: source, pages: [1, 2] }])).toEqual(
      [],
    );
  });

  it('debe resumir la última firma y ordenar las hojas', () => {
    // Arrange
    const signatures = [
      signature(4, '2026-12-10T15:00:00.000Z'),
      { ...signature(1, '2026-12-10T10:00:00.000Z'), signerName: 'Luis Gómez' },
    ];

    // Act
    const info = buildSignatureInfo(signatures, {
      sha256: 'x',
      certificateSubject: 'y',
    });

    // Assert
    expect(info.signedAt).toBe('2026-12-10T15:00:00.000Z');
    expect(info.pages?.map((item) => item.page)).toEqual([1, 4]);
  });
});
