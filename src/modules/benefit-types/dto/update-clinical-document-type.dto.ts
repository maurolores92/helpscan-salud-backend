import { PartialType } from '@nestjs/mapped-types';
import { CreateClinicalDocumentTypeDto } from './create-clinical-document-type.dto';

export class UpdateClinicalDocumentTypeDto extends PartialType(
  CreateClinicalDocumentTypeDto,
) {}
