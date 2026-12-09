import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  Min,
} from 'class-validator';

/** Lista de documentos sobre los que se aplica una acción masiva. */
export class DocumentIdsDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Seleccioná al menos un documento' })
  @ArrayMaxSize(200)
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(1, { each: true })
  documentIds: number[];
}
