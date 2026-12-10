import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { SignaturePlacementDto } from './signature-placement.dto';

/** Las firmas a estampar en una sola operación: una o varias hojas (por ejemplo, todas). */
export class SignDocumentDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Ubicá la firma en al menos una hoja' })
  @ArrayMaxSize(2000)
  @ValidateNested({ each: true })
  @Type(() => SignaturePlacementDto)
  placements: SignaturePlacementDto[];
}
