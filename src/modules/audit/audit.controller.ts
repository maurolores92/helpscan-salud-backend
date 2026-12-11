import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { AuditService } from './audit.service';
import { QueryAuditDto } from './dto/query-audit.dto';
import { QueryEntityHistoryDto } from './dto/query-entity-history.dto';
import { QueryAttendedPatientsDto } from './dto/query-attended-patients.dto';
import { AuditQueryService } from './services/audit-query.service';
import { AuditTimelineService } from './services/audit-timeline.service';
import { AuditAttendanceStatsService } from './services/audit-attendance-stats.service';
import { Auth } from '../auth/decorators/auth.decorator';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';

/**
 * Auditoría de la compañía. Todos los endpoints exigen `VIEW_AUDITS`
 * (por defecto solo el administrador de la compañía).
 */
@Auth()
@RequirePermission('VIEW_AUDITS')
@Controller('audit')
export class AuditController {
  constructor(
    private readonly auditService: AuditService,
    private readonly queryService: AuditQueryService,
    private readonly timelineService: AuditTimelineService,
    private readonly attendanceStatsService: AuditAttendanceStatsService,
  ) {}

  /**
   * Consulta paginada con aislamiento estricto por compañía.
   * Filtros: módulos, acción, usuario, paciente, expediente, rango de fechas y texto libre.
   */
  @Get()
  findAll(@GetUser() user: any, @Query() query: QueryAuditDto) {
    return this.auditService.findAll(query, user);
  }

  /** Usuarios de la compañía para el filtro "Usuario". */
  @Get('actors')
  findActors(@GetUser() user: any) {
    return this.queryService.findActors(user);
  }

  /** Pacientes atendidos en un rango de fechas: total, por usuario, por día y detalle. */
  @Get('attended-patients')
  getAttendedPatients(
    @GetUser() user: any,
    @Query() query: QueryAttendedPatientsDto,
  ) {
    return this.attendanceStatsService.getAttendedPatients(query, user);
  }

  /** Historial del paciente, incluidos sus documentos y expedientes. */
  @Get('history/patients/:id')
  findPatientHistory(
    @GetUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Query() query: QueryEntityHistoryDto,
  ) {
    return this.timelineService.findPatientHistory(id, query, user);
  }

  /** Historial del expediente: creación, carga de datos, documentos y firmas. */
  @Get('history/case-files/:id')
  findCaseFileHistory(
    @GetUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Query() query: QueryEntityHistoryDto,
  ) {
    return this.timelineService.findCaseFileHistory(id, query, user);
  }

  /** Historial de un documento. */
  @Get('history/documents/:id')
  findDocumentHistory(
    @GetUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Query() query: QueryEntityHistoryDto,
  ) {
    return this.timelineService.findDocumentHistory(id, query, user);
  }
}
