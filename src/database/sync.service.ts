import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { InjectConnection } from '@nestjs/sequelize';
import { Sequelize } from 'sequelize';
import { SeedService } from '../modules/seeders/seeders.service';
import { ensureTenantDirectories } from '../common/utils/storage-path.util';
import {
  SCHEMA_PATCH_STATEMENTS,
  SINGLE_COLUMN_INDEXES,
} from './schema-patch.statements';

@Injectable()
export class SyncService implements OnModuleInit {
  private readonly logger = new Logger(SyncService.name);

  constructor(
    @InjectConnection() private readonly sequelize: Sequelize,
    private readonly seedService: SeedService,
  ) {}

  async onModuleInit() {
    const isForceSync = process.env.DB_FORCE_SYNC === 'true';
    const models = this.sequelize.models;

    const syncOrder = [
      'Plan',
      'PlanExchangeConfig',
      'Company',
      'FtpDevice',
      'CompanyMonthlyUsage',
      'Role',
      'Users',
      'Permission',
      'RolePermission',
      'UserPermission',
      'AuditLog',
      'Notification',
      'NotificationPreference',
      'PushSubscription',
      'Patient',
      'ClinicalDocumentType',
      'Document',
      'BenefitType',
      'BenefitTypeRequirement',
      'CaseFile',
      'CaseFileDocument',
      'CompanyEmailChannel',
      'EmailMessage',
      'CompanyWhatsappChannel',
      'WhatsappMessage',
      'CompanyTelegramChannel',
      'TelegramMessage',
      'DemoRequest',
      'SecurityIpIntelligence',
      'SecurityLoginEvent',
      'SecurityErrorLog',
      'SecurityAccessLog',
    ];

    if (isForceSync) {
      this.logger.warn(
        'DB_FORCE_SYNC=true: Eliminando tablas para recrear esquemas limpios de HelpScan Salud...',
      );
      for (const modelName of [...syncOrder].reverse()) {
        const model = models[modelName];
        if (model) {
          try {
            await model.drop({ cascade: true });
          } catch {}
        }
      }
    }

    this.logger.log('Sincronizando modelos de HelpScan Salud...');
    for (const modelName of syncOrder) {
      const model = models[modelName];
      if (model) {
        await model.sync();
      }
    }

    await this.ensureIndexes();

    try {
      await this.seedService.seedAll();
      this.logger.log('Semillas de HelpScan Salud sincronizadas exitosamente.');
    } catch (error: any) {
      this.logger.error('Error al ejecutar semillas iniciales:', error.message);
    }

    await this.sanitizeMultitenantDataIsolation();
    await this.provisionTenantStorageDirectories();

    this.logger.log(
      '🚀 Base de datos HelpScan Salud sincronizada y lista para operar.',
    );
  }

  private async ensureIndexes() {
    for (const idx of SINGLE_COLUMN_INDEXES) {
      try {
        await this.sequelize.query(
          `CREATE INDEX IF NOT EXISTS "${idx.name}" ON "${idx.table}" ("${idx.column}");`,
        );
      } catch {}
    }

    for (const sql of SCHEMA_PATCH_STATEMENTS) {
      try {
        await this.sequelize.query(sql);
      } catch {}
    }
  }

  private async sanitizeMultitenantDataIsolation() {
    const cleanupQueries = [
      // El Super Admin global nunca debe pertenecer a una compañía tenant específica
      `UPDATE "users" SET "company_id" = NULL WHERE LOWER("username") = 'superadmin' OR "role_id" IN (SELECT "id" FROM "roles" WHERE "slug" = 'superadmin');`,
      // Limpiar company_id residual en auditorías de entidades globales de plataforma
      `UPDATE "audits" SET "company_id" = NULL WHERE LOWER("entity") IN ('plan', 'plans', 'permission', 'permissions', 'demorequest');`,
      // Purgar cualquier notificación cruzada recibida por usuarios de otra compañía
      `DELETE FROM "notifications" n USING "users" u WHERE n."user_id" = u."id" AND u."company_id" IS NOT NULL AND n."company_id" IS NOT NULL AND n."company_id" <> u."company_id";`,
      `DELETE FROM "notifications" n USING "users" u WHERE n."user_id" = u."id" AND u."company_id" IS NOT NULL AND n."type" = 'system.company_created';`,
    ];

    for (const sql of cleanupQueries) {
      try {
        await this.sequelize.query(sql);
      } catch {}
    }
  }

  private async provisionTenantStorageDirectories() {
    try {
      const companyModel = this.sequelize.models['Company'];
      if (!companyModel) return;
      const companies = await companyModel.findAll({
        attributes: ['id', 'name', 'slug'],
        raw: true,
      });
      for (const comp of companies as unknown as Array<{
        id: number;
        name?: string;
        slug?: string;
      }>) {
        ensureTenantDirectories(comp.id, comp.slug || comp.name);
      }
      this.logger.log(
        `📁 Directorios storage/tenancy/company_<id>_<slug>/{inbox,vault,quarantine} listos para ${companies.length} compañía(s).`,
      );
    } catch (error: any) {
      this.logger.warn(
        `No se pudieron aprovisionar directorios de storage: ${error?.message}`,
      );
    }
  }
}
