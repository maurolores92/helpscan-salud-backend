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

/** Un grupo de hojas que se convierte en un documento nuevo. */
export class SplitSegmentDto {
  /** Páginas del PDF original (base 1). El orden define el orden dentro del documento nuevo. */
  @IsArray()
  @ArrayMinSize(1, { message: 'Cada grupo debe tener al menos una hoja' })
  @ArrayMaxSize(5000)
  @IsInt({ each: true })
  @Min(1, { each: true })
  pages: number[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  clinicalDocumentTypeId?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  title?: string | null;
}

export class SplitDocumentDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Definí al menos un grupo de hojas' })
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => SplitSegmentDto)
  segments: SplitSegmentDto[];
}
