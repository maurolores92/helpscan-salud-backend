import { Type } from 'class-transformer';
import { IsInt, IsNumber, Max, Min } from 'class-validator';

/**
 * Hoja y recuadro donde va la firma, en proporciones (0 a 1) de la hoja tal como se ve,
 * con origen arriba a la izquierda. Así no depende del zoom ni de la pantalla.
 */
export class SignaturePlacementDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1)
  x: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1)
  y: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0.02, { message: 'La firma es demasiado chica' })
  @Max(1)
  width: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0.01, { message: 'La firma es demasiado chica' })
  @Max(1)
  height: number;
}
