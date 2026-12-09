import { Type } from 'class-transformer';
import { IsInt, Min } from 'class-validator';

export class AttachCaseFileDocumentDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  requirementId: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  documentId: number;
}
