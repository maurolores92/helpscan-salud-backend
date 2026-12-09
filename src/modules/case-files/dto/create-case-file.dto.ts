import { Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateCaseFileDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  patientId: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  benefitTypeId: number;

  @IsOptional()
  @IsDateString({}, { message: 'La fecha de inicio no es válida' })
  serviceDateFrom?: string | null;

  @IsOptional()
  @IsDateString({}, { message: 'La fecha de fin no es válida' })
  serviceDateTo?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  authorizationNumber?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string | null;
}
