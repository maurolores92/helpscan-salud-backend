import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

/** Requisito dentro de un tipo de prestación. El orden de entrega es el orden del array. */
export class BenefitTypeRequirementDto {
  /** Presente al editar un requisito existente; ausente para uno nuevo. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  id?: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  documentTypeId: number;

  @IsOptional()
  @IsBoolean()
  isRequired?: boolean;

  @IsOptional()
  @IsBoolean()
  allowMultiple?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  notes?: string | null;
}
