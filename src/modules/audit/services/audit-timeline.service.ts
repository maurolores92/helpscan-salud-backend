import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, WhereOptions } from 'sequelize';
import { AuditAction, AuditLog } from '../audit.model';
import { Users } from '../../users/users.model';
import { requireTenantCompanyId } from '../../../common/utils/tenant-scope.util';
import { buildTenantScopeConditions } from '../helpers/audit-tenant-scope.helper';
import { QueryEntityHistoryDto } from '../dto/query-entity-history.dto';

const DEFAULT_LIMIT = 50;

/**
 * Historial (línea de tiempo) de un paciente, expediente o documento.
 * El historial del paciente incluye los eventos de sus documentos y expedientes.
 * Solo para usuarios tenant: el Super Admin no audita datos clínicos.
 */
@Injectable()
export class AuditTimelineService {
  constructor(
    @InjectModel(AuditLog) private readonly auditLogModel: typeof AuditLog,
  ) {}

  findPatientHistory(
    patientId: number,
    query: QueryEntityHistoryDto,
    actorUser: any,
  ) {
    return this.findTimeline({ patientId }, query, actorUser);
  }

  findCaseFileHistory(
    caseFileId: number,
    query: QueryEntityHistoryDto,
    actorUser: any,
  ) {
    return this.findTimeline({ caseFileId }, query, actorUser);
  }

  findDocumentHistory(
    documentId: number,
    query: QueryEntityHistoryDto,
    actorUser: any,
  ) {
    return this.findTimeline(
      { entity: 'Document', entityId: String(documentId) },
      query,
      actorUser,
    );
  }

  /** Compatibilidad: últimos eventos de una entidad puntual. */
  async findByEntity(
    entity: string,
    entityId: string,
    actorUser: any,
    limit = 20,
  ) {
    const { data } = await this.findTimeline(
      { entity, entityId },
      { limit, includeReads: true },
      actorUser,
    );
    return data;
  }

  private async findTimeline(
    subject: WhereOptions,
    query: QueryEntityHistoryDto,
    actorUser: any,
  ) {
    const companyId = requireTenantCompanyId(actorUser);
    const limit = query.limit ?? DEFAULT_LIMIT;
    const offset = query.offset ?? 0;

    const conditions: WhereOptions[] = [
      ...buildTenantScopeConditions(companyId),
      subject,
    ];
    if (query.action) conditions.push({ action: query.action });
    if (!query.includeReads && query.action !== AuditAction.READ) {
      conditions.push({ action: { [Op.ne]: AuditAction.READ } });
    }

    const { rows, count } = await this.auditLogModel.findAndCountAll({
      where: { [Op.and]: conditions },
      attributes: [
        'id',
        'entity',
        'entityId',
        'action',
        'actionLabel',
        'description',
        'payload',
        'userName',
        'userId',
        'patientId',
        'caseFileId',
        'createdAt',
      ],
      limit,
      offset,
      order: [['createdAt', 'DESC']],
      include: [
        {
          model: Users,
          as: 'user',
          attributes: ['id', 'name', 'lastName', 'email'],
          required: false,
        },
      ],
    });

    return { data: rows, total: count, limit, offset };
  }
}
