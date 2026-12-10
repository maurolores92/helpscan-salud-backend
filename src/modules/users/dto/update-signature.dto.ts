import { IsOptional, IsString, MaxLength } from 'class-validator';
import { MAX_SIGNATURE_DATA_URL_LENGTH } from '../helpers/signature-image.codec';

export class UpdateSignatureDto {
  /** PNG de la firma como data URL (`data:image/png;base64,...`); `null` la elimina. */
  @IsOptional()
  @IsString()
  @MaxLength(MAX_SIGNATURE_DATA_URL_LENGTH, {
    message: 'La imagen de la firma supera los 512 KB.',
  })
  signature?: string | null;
}
