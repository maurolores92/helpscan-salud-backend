import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { AttachCaseFileDocumentDto } from './dto/attach-case-file-document.dto';
import { AttachCaseFileDocumentsDto } from './dto/attach-case-file-documents.dto';
import { SavePageSelectionsDto } from './dto/save-page-selections.dto';
import { CaseFileBulkAttachmentService } from './services/case-file-bulk-attachment.service';
import { CaseFileDocumentGenerationService } from './services/case-file-document-generation.service';
import { CaseFilePageSelectionsService } from './services/case-file-page-selections.service';
import { CreateCaseFileDto } from './dto/create-case-file.dto';
import { QueryCaseFileDto } from './dto/query-case-file.dto';
import { UpdateCaseFileDto } from './dto/update-case-file.dto';
import { CaseFileDocumentsService } from './services/case-file-documents.service';
import { CaseFilesService } from './services/case-files.service';

/**
 * @controller CaseFilesController
 * Expedientes de pacientes y carga de documentos en su checklist.
 */
@Controller('case-files')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class CaseFilesController {
  constructor(
    private readonly caseFilesService: CaseFilesService,
    private readonly caseFileDocumentsService: CaseFileDocumentsService,
    private readonly bulkAttachmentService: CaseFileBulkAttachmentService,
    private readonly pageSelectionsService: CaseFilePageSelectionsService,
    private readonly generationService: CaseFileDocumentGenerationService,
  ) {}

  @Get()
  @RequirePermission('READ_CASE_FILE')
  findAll(@Query() query: QueryCaseFileDto, @GetUser() user: any) {
    return this.caseFilesService.findAll(query, user);
  }

  @Get(':id')
  @RequirePermission('READ_CASE_FILE')
  findOne(@Param('id', ParseIntPipe) id: number, @GetUser() user: any) {
    return this.caseFilesService.findById(id, user);
  }

  @Post()
  @RequirePermission('CREATE_CASE_FILE')
  create(@Body() dto: CreateCaseFileDto, @GetUser() user: any) {
    return this.caseFilesService.create(dto, user);
  }

  @Patch(':id')
  @RequirePermission('UPDATE_CASE_FILE')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCaseFileDto,
    @GetUser() user: any,
  ) {
    return this.caseFilesService.update(id, dto, user);
  }

  @Delete(':id')
  @RequirePermission('DELETE_CASE_FILE')
  remove(@Param('id', ParseIntPipe) id: number, @GetUser() user: any) {
    return this.caseFilesService.remove(id, user);
  }

  @Post(':id/documents')
  @RequirePermission('UPDATE_CASE_FILE')
  attachDocument(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AttachCaseFileDocumentDto,
    @GetUser() user: any,
  ) {
    return this.caseFileDocumentsService.attach(id, dto, user);
  }

  /** Adjunta varios documentos a un requisito y confirma su tipo de documento. */
  @Post(':id/documents/bulk')
  @RequirePermission('UPDATE_CASE_FILE')
  attachDocuments(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AttachCaseFileDocumentsDto,
    @GetUser() user: any,
  ) {
    return this.bulkAttachmentService.attachMany(id, dto, user);
  }

  /** Hojas de un lote ya asociadas a tipos de documento del expediente. */
  @Get(':id/page-selections')
  @RequirePermission('READ_CASE_FILE')
  findPageSelections(
    @Param('id', ParseIntPipe) id: number,
    @Query('documentId', ParseIntPipe) documentId: number,
    @GetUser() user: any,
  ) {
    return this.pageSelectionsService.findForDocument(id, documentId, user);
  }

  /** Guarda qué hojas de un lote corresponden a cada tipo de documento (sin generar archivos). */
  @Put(':id/page-selections')
  @RequirePermission('UPDATE_CASE_FILE')
  savePageSelections(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SavePageSelectionsDto,
    @GetUser() user: any,
  ) {
    return this.pageSelectionsService.replaceForDocument(id, dto, user);
  }

  /** Expediente completo: genera los PDFs de cada tipo de documento a partir de las hojas asociadas. */
  @Post(':id/generate-documents')
  @RequirePermission('UPDATE_CASE_FILE')
  generateDocuments(
    @Param('id', ParseIntPipe) id: number,
    @GetUser() user: any,
  ) {
    return this.generationService.generate(id, user);
  }

  @Delete(':id/documents/:attachmentId')
  @RequirePermission('UPDATE_CASE_FILE')
  detachDocument(
    @Param('id', ParseIntPipe) id: number,
    @Param('attachmentId', ParseIntPipe) attachmentId: number,
    @GetUser() user: any,
  ) {
    return this.caseFileDocumentsService.detach(id, attachmentId, user);
  }
}
