import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { CreatePatientDto } from './dto/create-patient.dto';
import { QueryPatientDto } from './dto/query-patient.dto';
import { UpdatePatientDto } from './dto/update-patient.dto';
import { PatientsService } from './patients.service';

/**
 * @controller PatientsController
 * Gestión de pacientes de la institución. Todas las rutas son privadas y exigen permiso específico.
 */
@Controller('patients')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class PatientsController {
  constructor(private readonly patientsService: PatientsService) {}

  @Get()
  @RequirePermission('READ_PATIENT')
  findAll(@Query() query: QueryPatientDto, @GetUser() user: any) {
    return this.patientsService.findAll(query, user);
  }

  @Get(':id')
  @RequirePermission('READ_PATIENT')
  findOne(@Param('id', ParseIntPipe) id: number, @GetUser() user: any) {
    return this.patientsService.findById(id, user);
  }

  @Post()
  @RequirePermission('CREATE_PATIENT')
  create(@Body() dto: CreatePatientDto, @GetUser() user: any) {
    return this.patientsService.create(dto, user);
  }

  @Patch(':id')
  @RequirePermission('UPDATE_PATIENT')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdatePatientDto, @GetUser() user: any) {
    return this.patientsService.update(id, dto, user);
  }

  @Delete(':id')
  @RequirePermission('DELETE_PATIENT')
  remove(@Param('id', ParseIntPipe) id: number, @GetUser() user: any) {
    return this.patientsService.remove(id, user);
  }
}
