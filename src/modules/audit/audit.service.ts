import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import {
  AuditLog,
  AuditAction,
  AuditActionLabel,
  buildAuditDescription,
} from './audit.model';
import { Users } from '../users/users.model';
import { Role } from '../role/role.model';
import { QueryAuditDto } from './dto/query-audit.dto';
import { sanitizeAuditPayload } from './helpers/audit-payload-sanitizer';
import { AuditQueryService } from './services/audit-query.service';
import { AuditTimelineService } from './services/audit-timeline.service';

export interface CreateAuditLogDto {
  companyId?: number | null;
  userId?: number;
  userName?: string;
  action: AuditAction;
  entity: string;
  entityId?: string | number;
  /** Paciente al que refiere el evento: alimenta el historial del paciente y el conteo de atendidos. */
  patientId?: number | null;
  /** Expediente al que refiere el evento: alimenta el historial del expediente. */
  caseFileId?: number | null;
  payload?: Record<string, any>;
  ipAddress?: string;
  description?: string;
}

const GLOBAL_ENTITIES = ['plan', 'plans', 'permission', 'permissions'];

/**
 * Punto de entrada de la auditoría: registra eventos y delega las consultas
 * en `AuditQueryService` y `AuditTimelineService`.
 */
@Injectable()
export class AuditService {
  constructor(
    @InjectModel(AuditLog) private readonly auditLogModel: typeof AuditLog,
    private readonly queryService: AuditQueryService,
    private readonly timelineService: AuditTimelineService,
  ) {}

  /** Registra un evento. Nunca lanza: un fallo de auditoría no debe cortar la operación de negocio. */
  async log(data: CreateAuditLogDto): Promise<void> {
    await this.logMany([data]);
  }

  /**
   * Registra varios eventos de un mismo actor en una sola inserción (p. ej. un registro por documento
   * en operaciones masivas, para que cada paciente vea el suyo en su historial).
   */
  async logMany(entries: CreateAuditLogDto[]): Promise<void> {
    if (!entries.length) return;
    try {
      const actor = await this.resolveActor(entries[0]);
      await this.auditLogModel.bulkCreate(
        entries.map((data) => this.buildRow(data, actor)),
      );
    } catch (error) {
      console.error('Failed to create audit log:', error);
    }
  }

  private buildRow(
    data: CreateAuditLogDto,
    actor: { userName?: string; companyId: number | null },
  ) {
    const isGlobalEntity = GLOBAL_ENTITIES.includes(
      String(data.entity || '').toLowerCase(),
    );
    return {
      companyId: isGlobalEntity ? null : (data.companyId ?? actor.companyId),
      userId: data.userId ?? null,
      userName: data.userName ?? actor.userName ?? null,
      action: data.action,
      actionLabel: AuditActionLabel[data.action] ?? data.action,
      description: buildAuditDescription(
        data.action,
        data.entity,
        data.description,
      ),
      entity: data.entity,
      entityId: data.entityId != null ? String(data.entityId) : null,
      patientId: data.patientId ?? null,
      caseFileId: data.caseFileId ?? null,
      payload: data.payload
        ? JSON.stringify(sanitizeAuditPayload(data.payload))
        : null,
      ipAddress: data.ipAddress ?? null,
    };
  }

  findAll(query: QueryAuditDto, actorUser?: any) {
    return this.queryService.findAll(query, actorUser);
  }

  findByEntity(entity: string, entityId: string, actorUser?: any, limit = 20) {
    return this.timelineService.findByEntity(
      entity,
      entityId,
      actorUser,
      limit,
    );
  }

  /** Completa nombre y compañía del actor cuando el llamador no los informó. */
  private async resolveActor(data: CreateAuditLogDto) {
    const resolved = {
      userName: data.userName,
      companyId: data.companyId ?? null,
    };
    if (!data.userId || (resolved.userName && resolved.companyId !== null))
      return resolved;

    const user = await Users.findByPk(data.userId, {
      include: [{ model: Role, as: 'role', attributes: ['slug'] }],
    });
    if (!user) return resolved;

    resolved.userName ??= `${user.name || ''} ${user.lastName || ''}`.trim();
    const actorIsSuperAdmin =
      String(user.username || '').toLowerCase() === 'superadmin' ||
      user.role?.slug === 'superadmin';
    if (!actorIsSuperAdmin && resolved.companyId === null && user.companyId) {
      resolved.companyId = user.companyId;
    }
    return resolved;
  }
}
