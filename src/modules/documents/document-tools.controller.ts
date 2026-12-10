import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Response } from 'express';
import { RequireTenantModule } from '../../common/decorators/require-tenant-module.decorator';
import { TenantModuleGuard } from '../../common/guards/tenant-module.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { BundleDocumentsQueryDto } from './dto/bundle-documents-query.dto';
import { SplitDocumentDto } from './dto/split-document.dto';
import { AssignDocumentsPatientDto } from './dto/assign-documents-patient.dto';
import { DocumentPatientAssignmentService } from './services/document-patient-assignment.service';
import { DocumentPatientSuggestionService } from './services/document-patient-suggestion.service';
import { DocumentIdsDto } from './dto/document-ids.dto';
import { UpdateDiscardedPagesDto } from './dto/update-discarded-pages.dto';
import { DocumentPageDiscardService } from './services/document-page-discard.service';
import { DocumentBundleService } from './services/document-bundle.service';
import { DocumentSplitService } from './services/document-split.service';
import { DocumentSplitSuggestionService } from './services/document-split-suggestion.service';

/**
 * @controller DocumentToolsController
 * Herramientas sobre PDFs: separar por hojas (con sugerencia de IA) y armar entregas (PDF único o ZIP ordenado).
 */
@Controller('document-tools')
@UseGuards(AuthGuard('jwt'), PermissionsGuard, TenantModuleGuard)
@RequireTenantModule('documents')
export class DocumentToolsController {
  constructor(
    private readonly splitService: DocumentSplitService,
    private readonly bundleService: DocumentBundleService,
    private readonly splitSuggestionService: DocumentSplitSuggestionService,
    private readonly patientAssignmentService: DocumentPatientAssignmentService,
    private readonly patientSuggestionService: DocumentPatientSuggestionService,
    private readonly pageDiscardService: DocumentPageDiscardService,
  ) {}

  /** Confirma el paciente sugerido por la IA en los documentos indicados. */
  @Post('patient-suggestions/accept')
  @RequirePermission('UPLOAD_DOCUMENT')
  acceptPatientSuggestions(@Body() dto: DocumentIdsDto, @GetUser() user: any) {
    return this.patientSuggestionService.accept(dto.documentIds, user);
  }

  /** Descarta el paciente sugerido por la IA en los documentos indicados. */
  @Post('patient-suggestions/dismiss')
  @RequirePermission('UPLOAD_DOCUMENT')
  dismissPatientSuggestions(@Body() dto: DocumentIdsDto, @GetUser() user: any) {
    return this.patientSuggestionService.dismiss(dto.documentIds, user);
  }

  /** Asocia varios documentos a un paciente (paso previo para adjuntarlos a su expediente). */
  @Post('assign-patient')
  @RequirePermission('UPLOAD_DOCUMENT')
  assignPatient(@Body() dto: AssignDocumentsPatientDto, @GetUser() user: any) {
    return this.patientAssignmentService.assign(dto, user);
  }

  /** Sugiere grupos de hojas con IA a partir del encabezado de cada hoja. El usuario los corrige antes de generar. */
  @Post(':id/split-suggestion')
  @RequirePermission('UPLOAD_DOCUMENT')
  suggestSplit(@Param('id', ParseIntPipe) id: number, @GetUser() user: any) {
    return this.splitSuggestionService.suggest(id, user);
  }

  @Post(':id/split')
  @RequirePermission('UPLOAD_DOCUMENT')
  split(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SplitDocumentDto,
    @GetUser() user: any,
  ) {
    return this.splitService.split(id, dto, user);
  }

  /** Hojas descartadas del lote y hojas ya usadas (en expedientes o en documentos generados). */
  @Get(':id/page-status')
  @RequirePermission('VIEW_DOCUMENTS')
  getPageStatus(@Param('id', ParseIntPipe) id: number, @GetUser() user: any) {
    return this.pageDiscardService.getPageStatus(id, user);
  }

  /** Descarta o restaura hojas del lote (descarte lógico: el PDF original no se modifica). */
  @Put(':id/discarded-pages')
  @RequirePermission('UPLOAD_DOCUMENT')
  updateDiscardedPages(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateDiscardedPagesDto,
    @GetUser() user: any,
  ) {
    return this.pageDiscardService.updateDiscardedPages(id, dto, user);
  }

  @Get('bundle')
  @RequirePermission('VIEW_DOCUMENTS')
  async bundle(
    @Query() query: BundleDocumentsQueryDto,
    @GetUser() user: any,
    @Res() res: Response,
  ) {
    const file = await this.bundleService.build(query, user);

    res.set({
      'Content-Type': file.contentType,
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      'Content-Length': String(file.buffer.length),
    });
    res.end(file.buffer);
  }
}
