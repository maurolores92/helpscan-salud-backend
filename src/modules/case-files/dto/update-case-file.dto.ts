import { OmitType, PartialType } from '@nestjs/mapped-types';
import { CreateCaseFileDto } from './create-case-file.dto';

/** El paciente y el tipo de prestación no se cambian: definen el checklist del expediente. */
export class UpdateCaseFileDto extends PartialType(
  OmitType(CreateCaseFileDto, ['patientId', 'benefitTypeId'] as const),
) {}
