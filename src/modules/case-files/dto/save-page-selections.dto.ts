import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/** Hojas de un lote asociadas a un requisito (tipo de documento) del expediente. */
export class PageSelectionDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  requirementId: number;

  @IsArray()
  @ArrayMinSize(1, {
    message: 'Cada tipo de documento necesita al menos una hoja',
  })
  @ArrayMaxSize(5000)
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(1, { each: true })
  pages: number[];

  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string | null;
}

/**
 * Reemplaza la asociación de hojas de un documento (lote) con los requisitos del expediente.
 * No genera archivos: los documentos se generan desde el expediente cuando está completo.
 */
export class SavePageSelectionsDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  documentId: number;

  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => PageSelectionDto)
  selections: PageSelectionDto[];
}
