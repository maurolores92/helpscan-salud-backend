import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';

export class CatalogListQueryDto {
  /** `true` devuelve solo los registros activos (para selectores). */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  activeOnly?: boolean;
}
