import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { InjectConnection } from '@nestjs/sequelize';
import { Sequelize } from 'sequelize';
import { SeedService } from '../modules/seeders/seeders.service';
import { ensureTenantDirectories } from '../common/utils/storage-path.util';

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
    const singleColumnIndexes = [
      { table: 'plans', name: 'idx_plans_slug', column: 'slug' },
      { table: 'companies', name: 'idx_companies_slug', column: 'slug' },
      { table: 'companies', name: 'idx_companies_plan_id', column: 'plan_id' },
      {
        table: 'company_monthly_usages',
        name: 'idx_company_monthly_usages_company_id',
        column: 'company_id',
      },
      { table: 'users', name: 'idx_users_company_id', column: 'company_id' },
      { table: 'users', name: 'idx_users_email', column: 'email' },
      { table: 'roles', name: 'idx_roles_company_id', column: 'company_id' },
      { table: 'audits', name: 'idx_audits_company_id', column: 'company_id' },
      { table: 'audits', name: 'idx_audits_user_id', column: 'user_id' },
      {
        table: 'notifications',
        name: 'idx_notifications_company_id',
        column: 'company_id',
      },
      {
        table: 'notifications',
        name: 'idx_notifications_user_id',
        column: 'user_id',
      },
      {
        table: 'documents',
        name: 'idx_documents_company_id',
        column: 'company_id',
      },
      { table: 'documents', name: 'idx_documents_user_id', column: 'user_id' },
      { table: 'documents', name: 'idx_documents_status', column: 'status' },
      { table: 'documents', name: 'idx_documents_source', column: 'source' },
      {
        table: 'documents',
        name: 'idx_documents_file_hash',
        column: 'file_hash',
      },
      {
        table: 'ftp_devices',
        name: 'idx_ftp_devices_company_id',
        column: 'company_id',
      },
      {
        table: 'ftp_devices',
        name: 'idx_ftp_devices_status',
        column: 'status',
      },
      {
        table: 'company_email_channels',
        name: 'idx_email_channels_company_id',
        column: 'company_id',
      },
      {
        table: 'company_email_channels',
        name: 'idx_email_channels_user_id',
        column: 'user_id',
      },
      {
        table: 'email_messages',
        name: 'idx_email_messages_company_id',
        column: 'company_id',
      },
      {
        table: 'email_messages',
        name: 'idx_email_messages_user_id',
        column: 'user_id',
      },
      {
        table: 'email_messages',
        name: 'idx_email_messages_status',
        column: 'status',
      },
      {
        table: 'email_messages',
        name: 'idx_email_messages_message_id',
        column: 'message_id',
      },
      {
        table: 'company_whatsapp_channels',
        name: 'idx_whatsapp_channels_company_id',
        column: 'company_id',
      },
      {
        table: 'company_whatsapp_channels',
        name: 'idx_whatsapp_channels_user_id',
        column: 'user_id',
      },
      {
        table: 'whatsapp_messages',
        name: 'idx_whatsapp_messages_company_id',
        column: 'company_id',
      },
      {
        table: 'whatsapp_messages',
        name: 'idx_whatsapp_messages_user_id',
        column: 'user_id',
      },
      {
        table: 'whatsapp_messages',
        name: 'idx_whatsapp_messages_status',
        column: 'status',
      },
      {
        table: 'whatsapp_messages',
        name: 'idx_whatsapp_messages_external_id',
        column: 'external_message_id',
      },
      {
        table: 'company_telegram_channels',
        name: 'idx_telegram_channels_company_id',
        column: 'company_id',
      },
      {
        table: 'company_telegram_channels',
        name: 'idx_telegram_channels_user_id',
        column: 'user_id',
      },
      {
        table: 'telegram_messages',
        name: 'idx_telegram_messages_company_id',
        column: 'company_id',
      },
      {
        table: 'telegram_messages',
        name: 'idx_telegram_messages_user_id',
        column: 'user_id',
      },
      {
        table: 'telegram_messages',
        name: 'idx_telegram_messages_status',
        column: 'status',
      },
      {
        table: 'telegram_messages',
        name: 'idx_telegram_messages_external_id',
        column: 'external_message_id',
      },
      {
        table: 'demo_requests',
        name: 'idx_demo_requests_status',
        column: 'status',
      },
      {
        table: 'demo_requests',
        name: 'idx_demo_requests_created_at',
        column: 'created_at',
      },
      {
        table: 'security_ip_intelligence',
        name: 'idx_security_ip_blocked',
        column: 'is_blocked',
      },
      {
        table: 'security_ip_intelligence',
        name: 'idx_security_ip_last_seen',
        column: 'last_seen_at',
      },
      {
        table: 'security_login_events',
        name: 'idx_security_login_ip',
        column: 'ip_address',
      },
      {
        table: 'security_login_events',
        name: 'idx_security_login_event_type',
        column: 'event_type',
      },
      {
        table: 'security_login_events',
        name: 'idx_security_login_created_at',
        column: 'created_at',
      },
      {
        table: 'security_error_logs',
        name: 'idx_security_err_status',
        column: 'status_code',
      },
      {
        table: 'security_error_logs',
        name: 'idx_security_err_source',
        column: 'source',
      },
      {
        table: 'security_error_logs',
        name: 'idx_security_err_ip',
        column: 'ip_address',
      },
      {
        table: 'security_error_logs',
        name: 'idx_security_err_created_at',
        column: 'created_at',
      },
      {
        table: 'security_access_logs',
        name: 'idx_security_access_created_at',
        column: 'created_at',
      },
      {
        table: 'security_access_logs',
        name: 'idx_security_access_ip',
        column: 'ip_address',
      },
      {
        table: 'security_access_logs',
        name: 'idx_security_access_status_code',
        column: 'status_code',
      },
      {
        table: 'security_access_logs',
        name: 'idx_security_access_country_code',
        column: 'country_code',
      },
      {
        table: 'security_access_logs',
        name: 'idx_security_access_event_type',
        column: 'event_type',
      },
    ];

    for (const idx of singleColumnIndexes) {
      try {
        await this.sequelize.query(
          `CREATE INDEX IF NOT EXISTS "${idx.name}" ON "${idx.table}" ("${idx.column}");`,
        );
      } catch {}
    }

    const compositeIndexes = [
      `CREATE INDEX IF NOT EXISTS "idx_documents_company_type" ON "documents" ("company_id", "document_type");`,
      `CREATE INDEX IF NOT EXISTS "idx_documents_company_date" ON "documents" ("company_id", "document_date");`,
      `CREATE INDEX IF NOT EXISTS "idx_documents_extracted_data_gin" ON "documents" USING GIN ("extracted_data");`,
      `CREATE INDEX IF NOT EXISTS "idx_documents_fts_spanish" ON "documents" USING GIN (to_tsvector('spanish', coalesce("raw_text", '') || ' ' || coalesce("summary", '')));`,
      // Pacientes: búsqueda por apellido y unicidad de documento / N° HC por institución (ignora bajas lógicas)
      `CREATE INDEX IF NOT EXISTS "idx_patients_company_last_name" ON "patients" ("company_id", "last_name");`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_patients_company_document_unique" ON "patients" ("company_id", "document_type", "document_number") WHERE "deleted_at" IS NULL;`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_patients_company_record_unique" ON "patients" ("company_id", "clinical_record_number") WHERE "clinical_record_number" IS NOT NULL AND "deleted_at" IS NULL;`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_clinical_document_types_company_name" ON "clinical_document_types" ("company_id", LOWER("name"));`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_benefit_types_company_name" ON "benefit_types" ("company_id", LOWER("name"));`,
      `CREATE INDEX IF NOT EXISTS "idx_benefit_type_requirements_type_position" ON "benefit_type_requirements" ("benefit_type_id", "position");`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "patient_id" INTEGER REFERENCES "patients" ("id") ON DELETE SET NULL;`,
      `CREATE INDEX IF NOT EXISTS "idx_documents_company_patient" ON "documents" ("company_id", "patient_id");`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "parent_document_id" INTEGER REFERENCES "documents" ("id") ON DELETE SET NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "source_pages" INTEGER[];`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "source_parts" JSONB;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "page_texts" JSONB;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "suggested_patient_id" INTEGER REFERENCES "patients" ("id") ON DELETE SET NULL;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "patient_match" JSONB;`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "detected_patient" JSONB;`,
      `CREATE INDEX IF NOT EXISTS "idx_documents_company_suggested_patient" ON "documents" ("company_id", "suggested_patient_id");`,
      `ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "clinical_document_type_id" INTEGER REFERENCES "clinical_document_types" ("id") ON DELETE SET NULL;`,
      `CREATE INDEX IF NOT EXISTS "idx_documents_parent" ON "documents" ("parent_document_id");`,
      `CREATE INDEX IF NOT EXISTS "idx_documents_company_clinical_type" ON "documents" ("company_id", "clinical_document_type_id");`,
      `CREATE INDEX IF NOT EXISTS "idx_case_files_company_status" ON "case_files" ("company_id", "status");`,
      `CREATE INDEX IF NOT EXISTS "idx_case_files_company_patient" ON "case_files" ("company_id", "patient_id");`,
      `ALTER TABLE "case_file_documents" ADD COLUMN IF NOT EXISTS "pages" JSONB;`,
      `ALTER TABLE "case_file_documents" ADD COLUMN IF NOT EXISTS "title" VARCHAR(200);`,
      // Un mismo lote puede aportar varias selecciones de hojas al mismo requisito: la unicidad aplica solo a documentos completos.
      `DROP INDEX IF EXISTS "idx_case_file_documents_unique";`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_case_file_documents_unique_whole" ON "case_file_documents" ("case_file_id", "requirement_id", "document_id") WHERE "pages" IS NULL;`,
      `CREATE INDEX IF NOT EXISTS "idx_case_file_documents_document" ON "case_file_documents" ("document_id");`,
      // Un canal de cada tipo por usuario dentro de la compañía
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_email_channels_company_user_unique" ON "company_email_channels" ("company_id", "user_id") WHERE "user_id" IS NOT NULL;`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_whatsapp_channels_company_user_unique" ON "company_whatsapp_channels" ("company_id", "user_id") WHERE "user_id" IS NOT NULL;`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_telegram_channels_company_user_unique" ON "company_telegram_channels" ("company_id", "user_id") WHERE "user_id" IS NOT NULL;`,
    ];

    for (const sql of compositeIndexes) {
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
