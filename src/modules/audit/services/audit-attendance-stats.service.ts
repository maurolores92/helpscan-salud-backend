import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/sequelize';
import { QueryTypes, Sequelize } from 'sequelize';
import { AuditAction } from '../audit.model';
import { requireTenantCompanyId } from '../../../common/utils/tenant-scope.util';
import { QueryAttendedPatientsDto } from '../dto/query-attended-patients.dto';

/**
 * Acciones manuales que cuentan como "atención" de un paciente. Consultas (READ), descargas,
 * consultas IA y bajas no cuentan, y tampoco los procesos automáticos (sin usuario).
 */
export const ATTENDANCE_ACTIONS: AuditAction[] = [
  AuditAction.CREATE,
  AuditAction.UPDATE,
  AuditAction.UPLOAD,
  AuditAction.STATUS_CHANGE,
  AuditAction.SIGN,
  AuditAction.ATTACH,
  AuditAction.DETACH,
];

const REPORT_TIME_ZONE = 'America/Argentina/Buenos_Aires';
const MAX_PATIENT_ROWS = 500;

const ATTENDANCE_WHERE = `
  a."company_id" = :companyId
  AND a."patient_id" IS NOT NULL
  AND a."user_id" IS NOT NULL
  AND a."action" IN (:actions)
  AND a."created_at" BETWEEN :dateFrom AND :dateTo
  AND (CAST(:userId AS INTEGER) IS NULL OR a."user_id" = CAST(:userId AS INTEGER))`;

/** Resumen de pacientes atendidos en un rango de fechas (total, por usuario, por día y detalle). */
@Injectable()
export class AuditAttendanceStatsService {
  constructor(@InjectConnection() private readonly sequelize: Sequelize) {}

  async getAttendedPatients(query: QueryAttendedPatientsDto, actorUser: any) {
    const companyId = requireTenantCompanyId(actorUser);
    const dateFrom = new Date(query.dateFrom);
    const dateTo = new Date(query.dateTo);
    if (dateFrom > dateTo) {
      throw new BadRequestException(
        'La fecha "desde" no puede ser posterior a la fecha "hasta"',
      );
    }

    const replacements = {
      companyId,
      actions: ATTENDANCE_ACTIONS,
      dateFrom,
      dateTo,
      userId: query.userId ?? null,
      timeZone: REPORT_TIME_ZONE,
      maxRows: MAX_PATIENT_ROWS,
    };

    const [totals, byUser, byDay, patients] = await Promise.all([
      this.select<{ totalPatients: string; newPatients: string }>(
        TOTALS_SQL,
        replacements,
      ),
      this.select<{
        userId: number;
        userName: string;
        patients: string;
        actions: string;
      }>(BY_USER_SQL, replacements),
      this.select<{ day: string; patients: string }>(BY_DAY_SQL, replacements),
      this.select<Record<string, any>>(PATIENTS_SQL, replacements),
    ]);

    return {
      dateFrom: dateFrom.toISOString(),
      dateTo: dateTo.toISOString(),
      totalPatients: Number(totals[0]?.totalPatients ?? 0),
      newPatients: Number(totals[0]?.newPatients ?? 0),
      byUser: byUser.map((row) => ({
        ...row,
        patients: Number(row.patients),
        actions: Number(row.actions),
      })),
      byDay: byDay.map((row) => ({
        day: row.day,
        patients: Number(row.patients),
      })),
      patients: patients.map((row) => ({
        ...row,
        actions: Number(row.actions),
      })),
      patientsTruncated: patients.length >= MAX_PATIENT_ROWS,
    };
  }

  private select<T extends object>(
    sql: string,
    replacements: Record<string, unknown>,
  ) {
    return this.sequelize.query<T>(sql, {
      type: QueryTypes.SELECT,
      replacements,
    });
  }
}

const TOTALS_SQL = `
  SELECT
    COUNT(DISTINCT a."patient_id") AS "totalPatients",
    COUNT(DISTINCT a."patient_id") FILTER (
      WHERE a."action" = 'CREATE' AND a."entity" IN ('Patient', 'patients', 'patient')
    ) AS "newPatients"
  FROM "audits" a
  WHERE ${ATTENDANCE_WHERE};`;

const BY_USER_SQL = `
  SELECT
    a."user_id" AS "userId",
    COALESCE(NULLIF(TRIM(CONCAT(u."name", ' ', u."last_name")), ''), MAX(a."user_name")) AS "userName",
    COUNT(DISTINCT a."patient_id") AS "patients",
    COUNT(*) AS "actions"
  FROM "audits" a
  LEFT JOIN "users" u ON u."id" = a."user_id"
  WHERE ${ATTENDANCE_WHERE}
  GROUP BY a."user_id", u."name", u."last_name"
  ORDER BY "patients" DESC;`;

const BY_DAY_SQL = `
  SELECT
    TO_CHAR(a."created_at" AT TIME ZONE :timeZone, 'YYYY-MM-DD') AS "day",
    COUNT(DISTINCT a."patient_id") AS "patients"
  FROM "audits" a
  WHERE ${ATTENDANCE_WHERE}
  GROUP BY "day"
  ORDER BY "day";`;

const PATIENTS_SQL = `
  SELECT
    a."patient_id" AS "patientId",
    p."first_name" AS "firstName",
    p."last_name" AS "lastName",
    p."document_number" AS "documentNumber",
    MIN(a."created_at") AS "firstActionAt",
    MAX(a."created_at") AS "lastActionAt",
    COUNT(*) AS "actions",
    STRING_AGG(DISTINCT a."user_name", ', ') AS "userNames"
  FROM "audits" a
  LEFT JOIN "patients" p ON p."id" = a."patient_id"
  WHERE ${ATTENDANCE_WHERE}
  GROUP BY a."patient_id", p."first_name", p."last_name", p."document_number"
  ORDER BY "lastActionAt" DESC
  LIMIT :maxRows;`;
