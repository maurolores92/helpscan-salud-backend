import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { CaseFileStatus } from '../models/case-file.model';

export class QueryCaseFileDto {
  /** Busca por apellido, nombre o documento del paciente, o por N° de autorización. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  patientId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  benefitTypeId?: number;

  /** Expedientes donde está el documento: adjunto, con hojas asociadas o en documentos generados de él. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  documentId?: number;

  @IsOptional()
  @IsEnum(CaseFileStatus)
  status?: CaseFileStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
