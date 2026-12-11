import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, WhereOptions } from 'sequelize';
import { AuditLog } from '../audit.model';
import { Users } from '../../users/users.model';
import { Role } from '../../role/role.model';
import { Company } from '../../companies/company.model';
import { QueryAuditDto } from '../dto/query-audit.dto';
import {
  isPlatformSuperAdmin,
  requireTenantCompanyId,
} from '../../../common/utils/tenant-scope.util';
import {
  buildPlatformScopeConditions,
  buildTenantScopeConditions,
  expandEntityAliases,
  PLATFORM_ONLY_MODULES,
} from '../helpers/audit-tenant-scope.helper';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 500;

/** Listado paginado de la página de Auditoría, con aislamiento estricto por compañía. */
@Injectable()
export class AuditQueryService {
  constructor(
    @InjectModel(AuditLog) private readonly auditLogModel: typeof AuditLog,
  ) {}

  async findAll(query: QueryAuditDto, actorUser?: any) {
    const superAdmin = isPlatformSuperAdmin(actorUser);
    const limit = Math.min(query.limit ?? DEFAULT_LIMIT, MAX_LIMIT);
    const offset = query.offset ?? 0;

    const modules = this.requestedModules(query);
    if (
      !superAdmin &&
      modules.some((module) => PLATFORM_ONLY_MODULES.includes(module))
    ) {
      return { data: [], total: 0, limit, offset };
    }

    const andConditions: WhereOptions[] = [
      ...(superAdmin
        ? buildPlatformScopeConditions(
            Number(actorUser?.id) || undefined,
            query.companyId,
          )
        : buildTenantScopeConditions(requireTenantCompanyId(actorUser))),
      ...this.buildFilterConditions(query, modules),
    ];

    const { rows, count } = await this.auditLogModel.findAndCountAll({
      where: { [Op.and]: andConditions },
      limit,
      offset,
      order: [['createdAt', 'DESC']],
      distinct: true,
      subQuery: false,
      include: [
        {
          model: Users,
          as: 'user',
          attributes: ['id', 'name', 'lastName', 'email', 'image', 'companyId'],
          required: false,
          include: [
            {
              model: Role,
              as: 'role',
              attributes: ['name', 'slug'],
              required: false,
            },
          ],
        },
        {
          model: Company,
          as: 'company',
          attributes: ['id', 'name', 'slug'],
          required: false,
        },
      ],
    });

    return { data: rows, total: count, limit, offset };
  }

  /** Usuarios de la compañía que pueden aparecer como autores en el filtro de la auditoría. */
  async findActors(actorUser: any) {
    const companyId = requireTenantCompanyId(actorUser);
    return Users.findAll({
      where: { companyId },
      attributes: ['id', 'name', 'lastName', 'email'],
      order: [
        ['name', 'ASC'],
        ['lastName', 'ASC'],
      ],
      paranoid: false,
    });
  }

  private requestedModules(query: QueryAuditDto): string[] {
    if (query.entities?.length) return query.entities;
    return query.entity ? [query.entity] : [];
  }

  private buildFilterConditions(
    query: QueryAuditDto,
    modules: string[],
  ): WhereOptions[] {
    const conditions: WhereOptions[] = [];

    if (modules.length)
      conditions.push({ entity: { [Op.in]: expandEntityAliases(modules) } });
    if (query.entityId) conditions.push({ entityId: query.entityId });
    if (query.action) conditions.push({ action: query.action });
    if (query.userId) conditions.push({ userId: query.userId });
    if (query.patientId) conditions.push({ patientId: query.patientId });
    if (query.caseFileId) conditions.push({ caseFileId: query.caseFileId });
    if (query.dateFrom)
      conditions.push({ createdAt: { [Op.gte]: new Date(query.dateFrom) } });
    if (query.dateTo)
      conditions.push({ createdAt: { [Op.lte]: new Date(query.dateTo) } });

    const search = query.search?.trim();
    if (search) conditions.push(this.buildSearchCondition(search));

    return conditions;
  }

  private buildSearchCondition(search: string): WhereOptions {
    const isPostgres =
      this.auditLogModel.sequelize?.getDialect() === 'postgres';
    const likeOp = isPostgres ? Op.iLike : Op.like;
    const pattern = `%${search}%`;

    return {
      [Op.or]: [
        { description: { [likeOp]: pattern } },
        { userName: { [likeOp]: pattern } },
        { actionLabel: { [likeOp]: pattern } },
        { entity: { [likeOp]: pattern } },
        { entityId: { [likeOp]: pattern } },
        { '$user.name$': { [likeOp]: pattern } },
        { '$user.email$': { [likeOp]: pattern } },
      ],
    };
  }
}
