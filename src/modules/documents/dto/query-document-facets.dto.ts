import { IsIn, IsOptional } from 'class-validator';
import { DOCUMENT_LIST_SCOPES } from './query-document.dto';
import type { DocumentListScope } from './query-document.dto';

export class QueryDocumentFacetsDto {
  /** `inbox`: cuenta solo la bandeja por clasificar. `all` (por defecto): todos los documentos. */
  @IsOptional()
  @IsIn(DOCUMENT_LIST_SCOPES)
  scope?: DocumentListScope;
}
