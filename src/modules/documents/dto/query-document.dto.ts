import { IsEnum, IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { DocumentSource, DocumentStatus } from '../document.model';

export const DOCUMENT_LIST_SCOPES = ['inbox', 'all'] as const;
export type DocumentListScope = (typeof DOCUMENT_LIST_SCOPES)[number];

export class QueryDocumentDto {
  /**
   * `inbox`: solo documentos por clasificar (sin tipo confirmado ni ubicados en un expediente).
   * `all` (por defecto): todos.
   */
  @IsOptional()
  @IsIn(DOCUMENT_LIST_SCOPES)
  scope?: DocumentListScope;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsEnum(DocumentStatus)
  status?: DocumentStatus;

  @IsOptional()
  @IsEnum(DocumentSource)
  source?: DocumentSource;

  @IsOptional()
  @IsString()
  documentType?: string;

  /** Solo documentos de este paciente. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  patientId?: number;

  @IsOptional()
  @IsString()
  dateFrom?: string;

  @IsOptional()
  @IsString()
  dateTo?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  userId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number = 20;
}
