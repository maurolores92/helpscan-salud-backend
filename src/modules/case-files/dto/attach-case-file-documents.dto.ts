import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  Min,
} from 'class-validator';

/** Adjunta varios documentos a un mismo requisito (arrastrar y soltar desde Documentos). */
export class AttachCaseFileDocumentsDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  requirementId: number;

  @IsArray()
  @ArrayMinSize(1, { message: 'Seleccioná al menos un documento' })
  @ArrayMaxSize(200)
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(1, { each: true })
  documentIds: number[];
}
