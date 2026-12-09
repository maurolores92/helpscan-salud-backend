import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { requireTenantCompanyId } from '../../../common/utils/tenant-scope.util';
import { AuditAction } from '../../audit/audit.model';
import { AuditService } from '../../audit/audit.service';
import { Document } from '../document.model';
import { DocumentPatientAssignmentService } from './document-patient-assignment.service';

/** Confirma o descarta los pacientes sugeridos por la IA en el listado de Documentos. */
@Injectable()
export class DocumentPatientSuggestionService {
  constructor(
    @InjectModel(Document) private readonly documentModel: typeof Document,
    private readonly assignmentService: DocumentPatientAssignmentService,
    private readonly auditService: AuditService,
  ) {}

  /** Asocia cada documento a su paciente sugerido (los que no tienen sugerencia se ignoran). */
  async accept(
    documentIds: number[],
    user: any,
  ): Promise<{ accepted: number }> {
    const companyId = requireTenantCompanyId(user);
    const documents = await this.documentModel.findAll({
      where: {
        id: [...new Set(documentIds)],
        companyId,
        suggestedPatientId: { [Op.ne]: null },
      },
      attributes: ['id', 'suggestedPatientId'],
    });

    const byPatient = documents.reduce(
      (groups, document) =>
        groups.set(document.suggestedPatientId!, [
          ...(groups.get(document.suggestedPatientId!) ?? []),
          document.id,
        ]),
      new Map<number, number[]>(),
    );
    for (const [patientId, ids] of byPatient) {
      await this.assignmentService.assign(
        { documentIds: ids, patientId },
        user,
      );
    }

    return { accepted: documents.length };
  }

  /** Descarta la sugerencia (el dato leído por la IA se conserva en el documento). */
  async dismiss(
    documentIds: number[],
    user: any,
  ): Promise<{ dismissed: number }> {
    const companyId = requireTenantCompanyId(user);
    const [dismissed] = await this.documentModel.update(
      { suggestedPatientId: null, patientMatch: null },
      {
        where: {
          id: [...new Set(documentIds)],
          companyId,
          suggestedPatientId: { [Op.ne]: null },
        },
      },
    );
    if (dismissed) {
      await this.auditService.log({
        action: AuditAction.UPDATE,
        entity: 'Document',
        companyId,
        userId: user?.id,
        description: `Se descartó el paciente sugerido en ${dismissed} documentos`,
        payload: { operation: 'dismiss_patient_suggestion', documentIds },
      });
    }

    return { dismissed };
  }
}
