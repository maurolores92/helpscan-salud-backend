import { literal, Op, WhereOptions } from 'sequelize';

/** Entidades de plataforma que un tenant nunca puede ver. */
export const PLATFORM_ONLY_ENTITIES = [
  'Company',
  'companies',
  'company',
  'Plan',
  'plans',
  'plan',
  'Permission',
  'permissions',
  'permission',
];

/** Entidades privadas de cada tenant que el Super Admin no audita. */
export const TENANT_PRIVATE_ENTITIES_FOR_SUPERADMIN = [
  'Document',
  'documents',
  'document',
  'CompanyEmailChannel',
  'EmailMessage',
  'Patient',
  'patients',
  'patient',
  'ClinicalDocumentType',
  'BenefitType',
  'CaseFile',
  'Role',
  'roles',
  'role',
  'User',
  'users',
  'user',
];

/** Alias históricos con que se registró cada entidad (módulo). */
export const AUDIT_ENTITY_ALIASES: Record<string, string[]> = {
  User: ['User', 'users', 'user'],
  Role: ['Role', 'roles', 'role'],
  Company: ['Company', 'companies', 'company'],
  Plan: ['Plan', 'plans', 'plan'],
  Document: ['Document', 'documents', 'document'],
  Patient: ['Patient', 'patients', 'patient'],
  CaseFile: ['CaseFile'],
  Permission: ['Permission', 'permissions', 'permission'],
  Notification: ['Notification', 'notifications', 'notification'],
  Channel: [
    'CompanyEmailChannel',
    'CompanyWhatsappChannel',
    'CompanyTelegramChannel',
    'EmailMessage',
  ],
  Catalog: ['ClinicalDocumentType', 'BenefitType'],
};

export const PLATFORM_ONLY_MODULES = ['Company', 'Plan', 'Permission'];

export const expandEntityAliases = (entities: string[]): string[] =>
  entities.flatMap((entity) => AUDIT_ENTITY_ALIASES[entity] ?? [entity]);

const EXCLUDE_SUPERADMIN_ACTORS = literal(
  `("AuditLog"."user_id" IS NULL OR "AuditLog"."user_id" NOT IN (SELECT u."id" FROM "users" u LEFT JOIN "roles" r ON r."id" = u."role_id" WHERE LOWER(u."username") = 'superadmin' OR r."slug" = 'superadmin'))`,
);

const EXCLUDE_SUPERADMIN_NAMES = literal(
  `LOWER(COALESCE("AuditLog"."user_name", '')) NOT IN ('super admin', 'superadmin')`,
);

/**
 * Condiciones de aislamiento para un usuario tenant: solo su compañía, sin entidades
 * de plataforma ni movimientos hechos por el Super Admin.
 */
export const buildTenantScopeConditions = (
  companyId: number,
): WhereOptions[] => [
  { companyId },
  { entity: { [Op.notIn]: PLATFORM_ONLY_ENTITIES } },
  EXCLUDE_SUPERADMIN_ACTORS as unknown as WhereOptions,
  EXCLUDE_SUPERADMIN_NAMES as unknown as WhereOptions,
];

/** El Super Admin solo audita eventos de plataforma y su propia sesión. */
export const buildPlatformScopeConditions = (
  actorUserId?: number,
  companyId?: number,
): WhereOptions[] => {
  const conditions: WhereOptions[] = [
    {
      [Op.or]: [
        { entity: { [Op.notIn]: TENANT_PRIVATE_ENTITIES_FOR_SUPERADMIN } },
        ...(actorUserId ? [{ userId: actorUserId }] : []),
      ],
    },
  ];
  if (companyId) conditions.push({ companyId });
  return conditions;
};
