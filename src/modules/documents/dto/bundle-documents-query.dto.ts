import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export enum DocumentBundleMode {
  SINGLE_PDF = 'SINGLE_PDF',
  ZIP = 'ZIP',
}

/** `ids` llega como "4,9,2": el orden es el orden de la entrega. */
export class BundleDocumentsQueryDto {
  @Transform(({ value }) =>
    String(value ?? '')
      .split(',')
      .filter(Boolean)
      .map(Number),
  )
  @IsArray()
  @ArrayMinSize(1, { message: 'Elegí al menos un documento' })
  @ArrayMaxSize(200)
  @IsInt({ each: true })
  @Min(1, { each: true })
  ids: number[];

  @IsEnum(DocumentBundleMode)
  mode: DocumentBundleMode;

  /** Nombre base del archivo descargado (sin extensión). */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;
}
