/**
 * Columnas de contexto de auditoría (`patient_id`, `case_file_id`) y su completado histórico.
 *
 * El backfill corre una sola vez: cuando `SyncService` detecta que la columna `patient_id`
 * todavía no existía. Usa las relaciones actuales (documento → paciente, expediente → paciente),
 * por lo que un documento que cambió de paciente muestra sus eventos viejos en el paciente actual.
 */

export const AUDIT_CONTEXT_COLUMN_STATEMENTS: string[] = [
  `ALTER TABLE "audits" ADD COLUMN IF NOT EXISTS "patient_id" INTEGER;`,
  `ALTER TABLE "audits" ADD COLUMN IF NOT EXISTS "case_file_id" INTEGER;`,
  `CREATE INDEX IF NOT EXISTS "idx_audits_company_patient" ON "audits" ("company_id", "patient_id");`,
  `CREATE INDEX IF NOT EXISTS "idx_audits_company_case_file" ON "audits" ("company_id", "case_file_id");`,
  `CREATE INDEX IF NOT EXISTS "idx_audits_company_created_at" ON "audits" ("company_id", "created_at");`,
];

export const AUDIT_CONTEXT_BACKFILL_STATEMENTS: string[] = [
  // Eventos del propio paciente
  `UPDATE "audits" SET "patient_id" = "entity_id"::int
     WHERE "patient_id" IS NULL AND "entity" IN ('Patient', 'patients', 'patient') AND "entity_id" ~ '^[0-9]+$';`,
  // Eventos de expediente → expediente + paciente del expediente
  `UPDATE "audits" a SET "case_file_id" = cf."id", "patient_id" = COALESCE(a."patient_id", cf."patient_id")
     FROM "case_files" cf
     WHERE a."entity" = 'CaseFile' AND a."entity_id" ~ '^[0-9]+$' AND cf."id" = a."entity_id"::int;`,
  // Eventos de documento → paciente actual del documento
  `UPDATE "audits" a SET "patient_id" = d."patient_id"
     FROM "documents" d
     WHERE a."patient_id" IS NULL AND a."entity" = 'Document' AND a."entity_id" ~ '^[0-9]+$'
       AND d."id" = a."entity_id"::int AND d."patient_id" IS NOT NULL;`,
  // Eventos agrupados (sin entity_id) que guardaron el paciente en el payload
  `UPDATE "audits" SET "patient_id" = substring("payload" from '"patientId":([0-9]+)')::int
     WHERE "patient_id" IS NULL AND "payload" ~ '"patientId":[0-9]+';`,
];
