import { NotFoundException } from '@nestjs/common';
import { existsSync } from 'fs';
import { resolveSafeStorageFilePath } from '../../../common/utils/storage-path.util';
import { readDecryptedVaultFile } from '../../../common/utils/vault-crypto.util';
import { Document } from '../document.model';

/** Lee y descifra el PDF de un documento desde la bóveda de su compañía. */
export const readDocumentPdfBuffer = (
  document: Pick<Document, 'filePath' | 'companyId' | 'fileName'>,
): Buffer => {
  const fullPath = resolveSafeStorageFilePath(
    document.filePath,
    document.companyId,
    document.fileName,
  );
  if (!existsSync(fullPath)) {
    throw new NotFoundException(
      'El archivo físico no se encuentra en el almacenamiento',
    );
  }

  return readDecryptedVaultFile(fullPath, document.companyId);
};
