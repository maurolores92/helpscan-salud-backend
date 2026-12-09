import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { col, fn, Op } from 'sequelize';
import { Company } from '../../companies/company.model';
import { ClinicalDocumentType } from '../../benefit-types/models/clinical-document-type.model';
import { Patient } from '../../patients/patient.model';
import { Users } from '../../users/users.model';
import { Document } from '../document.model';
import { DocumentListScope, QueryDocumentDto } from '../dto/query-document.dto';
import { buildDocumentSearchWhere } from '../helpers/document-search.helper';
import { assignedPageCountAttribute, buildInboxCondition } from '../helpers/document-inbox.filter';
import {
  buildDocumentUploaderInclude,
  buildDocumentValidatorInclude,
} from '../helpers/document-user-includes.helper';

const COMPANY_INCLUDE = {
  model: Company,
  attributes: ['id', 'name', 'slug', 'legalName', 'tradeName'],
};

/** Paciente y tipo confirmado, para mostrarlos en el listado. */
const LIST_RELATION_INCLUDES = [
  {
    model: Patient,
    as: 'patient',
    attributes: ['id', 'firstName', 'lastName', 'documentType', 'documentNumber'],
    paranoid: false,
  },
  {
    model: Patient,
    as: 'suggestedPatient',
    attributes: ['id', 'firstName', 'lastName', 'documentType', 'documentNumber'],
  },
  { model: ClinicalDocumentType, as: 'clinicalDocumentType', attributes: ['id', 'name'] },
];

type CountRow<K extends string> = Record<K, string> & { count: string | number };

const toFacetValues = <K extends string>(rows: CountRow<K>[], key: K) =>
  rows
    .filter((row) => Boolean(row[key]))
    .map((row) => ({ value: row[key], count: Number(row.count) }));

/** Asegura que la operación se haga dentro de una compañía válida (aislamiento multitenant). */
export const assertValidCompanyScope = (companyId?: number | null): number => {
  const parsed = Number(companyId);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ForbiddenException(
      'Acceso denegado: Se requiere pertenecer a una compañía activa para operar con documentos.',
    );
  }
  return parsed;
};

/**
 * Consultas de solo lectura sobre documentos del tenant: listado paginado, detalle,
 * facetas para filtros y usuarios que cargaron documentos.
 */
@Injectable()
export class DocumentQueryService {
  constructor(
    @InjectModel(Document)
    private readonly documentModel: typeof Document,
  ) {}

  async findAll(companyId: number, query: QueryDocumentDto) {
    const scopedCompanyId = assertValidCompanyScope(companyId);
    const { page = 1, limit = 20 } = query;

    const { rows, count } = await this.documentModel.findAndCountAll({
      where: buildDocumentSearchWhere(scopedCompanyId, query),
      limit,
      offset: (page - 1) * limit,
      attributes: {
        exclude: ['rawText', 'pageTexts'],
        include: [assignedPageCountAttribute()],
      },
      order: [['createdAt', 'DESC']],
      include: [
        COMPANY_INCLUDE,
        buildDocumentUploaderInclude(),
        buildDocumentValidatorInclude(),
        ...LIST_RELATION_INCLUDES,
      ],
      distinct: true,
    });

    return {
      data: rows,
      meta: {
        totalItems: count,
        totalPages: Math.ceil(count / limit),
        currentPage: page,
        itemsPerPage: limit,
      },
    };
  }

  async findById(id: number, companyId: number): Promise<Document> {
    const scopedCompanyId = assertValidCompanyScope(companyId);
    const doc = await this.documentModel.findOne({
      where: { id, companyId: scopedCompanyId },
      // El texto por hoja puede ser grande en lotes; se usa solo del lado del servidor.
      attributes: { exclude: ['pageTexts'] },
      include: [COMPANY_INCLUDE, buildDocumentUploaderInclude(), buildDocumentValidatorInclude()],
    });

    if (!doc) {
      throw new NotFoundException(`Documento con ID ${id} no encontrado`);
    }
    return doc;
  }

  /** Valores y cantidades para los filtros; con `scope = 'inbox'`, solo de la bandeja por clasificar. */
  async getFacets(companyId: number, scope: DocumentListScope = 'all') {
    const scopedCompanyId = assertValidCompanyScope(companyId);
    const scopeWhere = {
      companyId: scopedCompanyId,
      ...(scope === 'inbox' ? { [Op.and]: [buildInboxCondition()] } : {}),
    };

    const [typeRows, statusRows, sourceRows] = await Promise.all([
      this.countGroupedBy('documentType', { ...scopeWhere, documentType: { [Op.ne]: null } }),
      this.countGroupedBy('status', scopeWhere),
      this.countGroupedBy('source', scopeWhere),
    ]);

    return {
      documentTypes: toFacetValues(typeRows, 'documentType'),
      statuses: toFacetValues(statusRows, 'status'),
      sources: toFacetValues(sourceRows, 'source'),
    };
  }

  /** Usuarios de la compañía que pueden figurar como origen/carga de documentos. */
  async listUploaders(companyId: number) {
    const scopedCompanyId = assertValidCompanyScope(companyId);
    return Users.findAll({
      where: { companyId: scopedCompanyId },
      attributes: ['id', 'name', 'lastName', 'username', 'email', 'status'],
      order: [
        ['name', 'ASC'],
        ['id', 'ASC'],
      ],
    });
  }

  private countGroupedBy<K extends string>(field: K, where: Record<string | symbol, unknown>) {
    return this.documentModel.findAll({
      attributes: [field, [fn('COUNT', col('id')), 'count']],
      where,
      group: [field],
      order: [[fn('COUNT', col('id')), 'DESC']],
      raw: true,
    }) as unknown as Promise<CountRow<K>[]>;
  }
}
