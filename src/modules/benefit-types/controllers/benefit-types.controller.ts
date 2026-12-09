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
import { CreateBenefitTypeDto } from '../dto/create-benefit-type.dto';
import { UpdateBenefitTypeDto } from '../dto/update-benefit-type.dto';
import { BenefitCatalogSeedService } from '../services/benefit-catalog-seed.service';
import { BenefitTypesService } from '../services/benefit-types.service';

/**
 * @controller BenefitTypesController
 * Tipos de prestación con su checklist ordenado de documentos requeridos.
 */
@Controller('benefit-types')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class BenefitTypesController {
  constructor(
    private readonly benefitTypesService: BenefitTypesService,
    private readonly seedService: BenefitCatalogSeedService,
  ) {}

  @Get()
  @RequirePermission('READ_BENEFIT_TYPE')
  findAll(@Query() query: CatalogListQueryDto, @GetUser() user: any) {
    return this.benefitTypesService.findAll(user, !query.activeOnly);
  }

  /** Carga el catálogo sugerido para IOMA sin duplicar lo existente. */
  @Post('seed-defaults')
  @RequirePermission('MANAGE_BENEFIT_TYPE')
  seedDefaults(@GetUser() user: any) {
    return this.seedService.seedDefaults(user);
  }

  @Get(':id')
  @RequirePermission('READ_BENEFIT_TYPE')
  findOne(@Param('id', ParseIntPipe) id: number, @GetUser() user: any) {
    return this.benefitTypesService.findById(id, user);
  }

  @Post()
  @RequirePermission('MANAGE_BENEFIT_TYPE')
  create(@Body() dto: CreateBenefitTypeDto, @GetUser() user: any) {
    return this.benefitTypesService.create(dto, user);
  }

  @Patch(':id')
  @RequirePermission('MANAGE_BENEFIT_TYPE')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateBenefitTypeDto,
    @GetUser() user: any,
  ) {
    return this.benefitTypesService.update(id, dto, user);
  }

  @Delete(':id')
  @RequirePermission('MANAGE_BENEFIT_TYPE')
  remove(@Param('id', ParseIntPipe) id: number, @GetUser() user: any) {
    return this.benefitTypesService.remove(id, user);
  }
}
