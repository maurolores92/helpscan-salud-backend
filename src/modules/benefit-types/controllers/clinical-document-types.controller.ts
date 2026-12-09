import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { GetUser } from '../../auth/decorators/get-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { CatalogListQueryDto } from '../dto/catalog-list-query.dto';
import { CreateClinicalDocumentTypeDto } from '../dto/create-clinical-document-type.dto';
import { UpdateClinicalDocumentTypeDto } from '../dto/update-clinical-document-type.dto';
import { ClinicalDocumentTypesService } from '../services/clinical-document-types.service';

/**
 * @controller ClinicalDocumentTypesController
 * Catálogo configurable de tipos de documento de la institución.
 */
@Controller('clinical-document-types')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class ClinicalDocumentTypesController {
  constructor(
    private readonly documentTypesService: ClinicalDocumentTypesService,
  ) {}

  @Get()
  @RequirePermission('READ_BENEFIT_TYPE')
  findAll(@Query() query: CatalogListQueryDto, @GetUser() user: any) {
    return this.documentTypesService.findAll(user, !query.activeOnly);
  }

  @Post()
  @RequirePermission('MANAGE_BENEFIT_TYPE')
  create(@Body() dto: CreateClinicalDocumentTypeDto, @GetUser() user: any) {
    return this.documentTypesService.create(dto, user);
  }

  @Patch(':id')
  @RequirePermission('MANAGE_BENEFIT_TYPE')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateClinicalDocumentTypeDto,
    @GetUser() user: any,
  ) {
    return this.documentTypesService.update(id, dto, user);
  }

  @Delete(':id')
  @RequirePermission('MANAGE_BENEFIT_TYPE')
  remove(@Param('id', ParseIntPipe) id: number, @GetUser() user: any) {
    return this.documentTypesService.remove(id, user);
  }
}
