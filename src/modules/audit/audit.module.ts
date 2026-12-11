import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { AuditLog } from './audit.model';
import { AuditService } from './audit.service';
import { AuditController } from './audit.controller';
import { AuditQueryService } from './services/audit-query.service';
import { AuditTimelineService } from './services/audit-timeline.service';
import { AuditAttendanceStatsService } from './services/audit-attendance-stats.service';

@Module({
  imports: [SequelizeModule.forFeature([AuditLog])],
  controllers: [AuditController],
  providers: [
    AuditService,
    AuditQueryService,
    AuditTimelineService,
    AuditAttendanceStatsService,
  ],
  exports: [AuditService],
})
export class AuditModule {}
