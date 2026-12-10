import { ArrayMaxSize, IsArray, IsInt, Min } from 'class-validator';

/** Lista completa de hojas descartadas del lote: lo que no esté acá queda restaurado. */
export class UpdateDiscardedPagesDto {
  @IsArray()
  @ArrayMaxSize(5000)
  @IsInt({ each: true })
  @Min(1, { each: true })
  pages: number[];
}
