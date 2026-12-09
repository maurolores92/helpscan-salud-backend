import { ConflictException } from '@nestjs/common';
import { ForeignKeyConstraintError, UniqueConstraintError } from 'sequelize';

/**
 * Traduce violaciones de integridad de la BD a errores HTTP legibles.
 * Los bloqueos "en uso" se apoyan en claves foráneas RESTRICT, sin acoplar módulos entre sí.
 */
export const rethrowCatalogConstraintError = (
  error: unknown,
  inUseMessage: string,
): never => {
  if (error instanceof ForeignKeyConstraintError)
    throw new ConflictException(inUseMessage);
  if (error instanceof UniqueConstraintError)
    throw new ConflictException('Ya existe un registro con ese nombre');
  throw error;
};

/** Escapa comodines de LIKE para comparar nombres de forma exacta (sin distinguir mayúsculas). */
export const escapeLikePattern = (value: string): string =>
  value.replace(/[\\%_]/g, (char) => `\\${char}`);
