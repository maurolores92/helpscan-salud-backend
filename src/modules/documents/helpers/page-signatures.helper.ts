import type {
  Document,
  DocumentSignatureInfo,
  PageSignature,
} from '../document.model';

type SignedSource = Pick<Document, 'id' | 'signatureInfo'>;

export interface SignedPagesPart {
  document: SignedSource;
  /** Hojas del documento de origen, en el orden en que quedan en el PDF nuevo. */
  pages: number[];
}

export interface SealSummary {
  sha256: string;
  certificateSubject: string;
}

/** Firmas por hoja de un documento (compatible con la firma única anterior a la firma por hoja). */
export const getPageSignatures = (
  info: DocumentSignatureInfo | null | undefined,
): PageSignature[] => {
  if (!info) return [];
  if (info.pages) return info.pages;

  return [
    {
      page: info.page ?? 1,
      signerName: info.signerName,
      signerUserId: null,
      signedAt: info.signedAt,
      ...(info.inheritedFromDocumentId
        ? { inheritedFromDocumentId: info.inheritedFromDocumentId }
        : {}),
    },
  ];
};

/**
 * Firmas que acompañan a las hojas copiadas a un PDF nuevo (separar hojas, generar documentos):
 * cada firma pasa a la posición que ocupa su hoja en el PDF nuevo.
 */
export const carryPageSignatures = (
  parts: SignedPagesPart[],
): PageSignature[] => {
  const carried: PageSignature[] = [];
  let offset = 0;
  for (const part of parts) {
    const signatures = getPageSignatures(part.document.signatureInfo);
    part.pages.forEach((sourcePage, index) => {
      signatures
        .filter((signature) => signature.page === sourcePage)
        .forEach((signature) =>
          carried.push({
            ...signature,
            page: offset + index + 1,
            inheritedFromDocumentId:
              signature.inheritedFromDocumentId ?? part.document.id,
          }),
        );
    });
    offset += part.pages.length;
  }
  return carried;
};

/** La firma más reciente (resume quién firmó por última vez). */
export const latestSignature = (
  signatures: PageSignature[],
): PageSignature | null =>
  signatures.reduce<PageSignature | null>(
    (latest, signature) =>
      !latest || signature.signedAt > latest.signedAt ? signature : latest,
    null,
  );

export const buildSignatureInfo = (
  signatures: PageSignature[],
  seal: SealSummary,
): DocumentSignatureInfo => {
  const latest = latestSignature(signatures);
  if (!latest)
    throw new Error('Un documento firmado necesita al menos una firma');

  return {
    signerName: latest.signerName,
    signedAt: latest.signedAt,
    pages: [...signatures].sort((a, b) => a.page - b.page),
    sha256: seal.sha256,
    certificateSubject: seal.certificateSubject,
  };
};
