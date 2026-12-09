import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { CaseFileOutputMode } from '../models/benefit-type.model';
import { BenefitTypeRequirementDto } from './benefit-type-requirement.dto';

export class CreateBenefitTypeDto {
  @IsString()
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @MaxLength(150)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  healthInsurer?: string | null;

  @IsOptional()
  @IsEnum(CaseFileOutputMode)
  outputMode?: CaseFileOutputMode;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  /** Lista completa y ordenada de requisitos (reemplaza la anterior al editar). */
  @IsArray()
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => BenefitTypeRequirementDto)
  requirements: BenefitTypeRequirementDto[];
}
