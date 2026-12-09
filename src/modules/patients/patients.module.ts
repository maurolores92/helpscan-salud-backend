import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { AuditModule } from '../audit/audit.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { Patient } from './patient.model';
import { PatientsController } from './patients.controller';
import { PatientsService } from './patients.service';

@Module({
  imports: [SequelizeModule.forFeature([Patient]), AuditModule, NotificationsModule],
  controllers: [PatientsController],
  providers: [PatientsService],
  exports: [SequelizeModule, PatientsService],
})
export class PatientsModule {}
