import { ConflictException } from '@nestjs/common';
import type { Document } from '../document.model';

type SignableDocument = Pick<Document, 'originalName' | 'signedAt'>;

/**
 * Impide operaciones que alterarían un documento firmado electrónicamente.
 * Eliminarlo sí está permitido: el usuario lo confirma con un aviso en el frontend.
 */
export const assertNotSigned = (
  documents: SignableDocument[],
  action: string,
): void => {
  const signed = documents.filter((document) => document.signedAt);
  if (!signed.length) return;

  const names = signed
    .slice(0, 3)
    .map((document) => `'${document.originalName}'`)
    .join(', ');
  const extra = signed.length > 3 ? ` y ${signed.length - 3} más` : '';
  throw new ConflictException(
    `No se puede ${action} ${signed.length === 1 ? 'el documento' : 'los documentos'} ${names}${extra}: ${signed.length === 1 ? 'está firmado' : 'están firmados'} electrónicamente.`,
  );
};
