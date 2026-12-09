import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  Min,
} from 'class-validator';

/** Asocia (o desasocia, con `patientId: null`) varios documentos a un paciente. */
export class AssignDocumentsPatientDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Seleccioná al menos un documento' })
  @ArrayMaxSize(200)
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(1, { each: true })
  documentIds: number[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  patientId: number | null;
}
