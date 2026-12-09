import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { col, fn, Op, where, WhereOptions } from 'sequelize';
import { NotificationsService } from '../../notifications/notifications.service';
import { Patient } from '../../patients/patient.model';
import { PatientsService } from '../../patients/patients.service';
import { Document } from '../document.model';
import { DetectedPatientData } from '../extraction/detected-patient.parser';
import {
  canCreatePatientFrom,
  lastNameSearchToken,
  normalizeIdentifier,
  PatientMatchInfo,
  PatientMatchMethod,
  pickNameMatch,
} from '../helpers/patient-match.helper';
import { DocumentProcessingQueueService } from './document-processing-queue.service';

const NAME_CANDIDATES_LIMIT = 30;
const CANDIDATE_ATTRIBUTES = [
  'id',
  'lastName',
  'firstName',
  'documentNumber',
  'birthDate',
];

interface PatientMatch {
  patient: Patient;
  method: PatientMatchMethod;
  documentNumberMismatch: boolean;
}

/**
 * Después del OCR/IA, busca al paciente del documento por DNI, N° de afiliado, N° de HC o nombre.
 * Si no existe y hay datos suficientes (apellido, nombre y documento), lo crea.
 * Nunca asocia directamente: deja una sugerencia que el usuario confirma desde Documentos.
 */
@Injectable()
export class DocumentPatientMatcherService implements OnModuleInit {
  private readonly logger = new Logger(DocumentPatientMatcherService.name);

  constructor(
    @InjectModel(Patient) private readonly patientModel: typeof Patient,
    private readonly patientsService: PatientsService,
    private readonly processingQueue: DocumentProcessingQueueService,
    private readonly notificationsService: NotificationsService,
  ) {}

  onModuleInit() {
    this.processingQueue.registerPostProcessHook((doc) =>
      this.suggestPatient(doc),
    );
  }

  async suggestPatient(doc: Document): Promise<void> {
    const detected = doc.detectedPatient;
    if (doc.patientId || doc.suggestedPatientId || !detected) return;

    const found = await this.findExisting(doc.companyId, detected);
    if (found === 'ambiguous') return;
    const match = found ?? (await this.createFromDocument(doc, detected));
    if (!match) return;

    const info: PatientMatchInfo = {
      method: match.method,
      createdPatient: match.method === 'created',
      documentNumberMismatch: match.documentNumberMismatch,
    };
    await doc.update({
      suggestedPatientId: match.patient.id,
      patientMatch: info,
    });
    this.logger.log(
      `Documento #${doc.id}: paciente sugerido #${match.patient.id} (${match.method})`,
    );
    this.emitDocumentUpdated(doc);
  }

  private async findExisting(
    companyId: number,
    detected: DetectedPatientData,
  ): Promise<PatientMatch | 'ambiguous' | null> {
    const byIdentifier = await this.findByIdentifiers(companyId, detected);
    if (byIdentifier) return byIdentifier;

    const token = lastNameSearchToken(detected.lastName);
    if (!token) return null;
    const candidates = await this.patientModel.findAll({
      where: {
        companyId,
        [Op.and]: [
          where(
            fn(
              'translate',
              fn('upper', col('last_name')),
              'ÁÉÍÓÚÜÑ',
              'AEIOUUN',
            ),
            {
              [Op.like]: `%${token}%`,
            },
          ),
        ],
      },
      attributes: CANDIDATE_ATTRIBUTES,
      limit: NAME_CANDIDATES_LIMIT,
    });
    const picked = pickNameMatch(detected, candidates);
    if (!picked || picked === 'ambiguous') return picked;

    const patient = candidates.find((candidate) => candidate.id === picked.id)!;
    return {
      patient,
      method: 'name',
      documentNumberMismatch: Boolean(
        detected.documentNumber &&
        patient.documentNumber !== detected.documentNumber,
      ),
    };
  }

  /** DNI, N° de afiliado y N° de HC identifican al paciente sin ambigüedad. */
  private async findByIdentifiers(
    companyId: number,
    detected: DetectedPatientData,
  ): Promise<PatientMatch | null> {
    const lookups: Array<[PatientMatchMethod, WhereOptions<Patient> | null]> = [
      [
        'document_number',
        detected.documentNumber
          ? { documentNumber: detected.documentNumber }
          : null,
      ],
      [
        'affiliate_number',
        normalizeIdentifier(detected.affiliateNumber)
          ? where(
              fn(
                'regexp_replace',
                fn('upper', col('affiliate_number')),
                '[^A-Z0-9]',
                '',
                'g',
              ),
              {
                [Op.eq]: normalizeIdentifier(detected.affiliateNumber),
              },
            )
          : null,
      ],
      [
        'clinical_record_number',
        detected.clinicalRecordNumber
          ? { clinicalRecordNumber: detected.clinicalRecordNumber }
          : null,
      ],
    ];

    for (const [method, condition] of lookups) {
      if (!condition) continue;
      const patients = await this.patientModel.findAll({
        where: { companyId, [Op.and]: [condition] },
        attributes: CANDIDATE_ATTRIBUTES,
        limit: 2,
      });
      if (patients.length === 1) {
        return { patient: patients[0], method, documentNumberMismatch: false };
      }
    }
    return null;
  }

  private async createFromDocument(
    doc: Document,
    detected: DetectedPatientData,
  ): Promise<PatientMatch | null> {
    if (!canCreatePatientFrom(detected)) return null;

    try {
      const patient = await this.patientsService.create(
        {
          lastName: detected.lastName!,
          firstName: detected.firstName!,
          documentType: detected.documentType ?? undefined,
          documentNumber: detected.documentNumber!,
          birthDate: detected.birthDate ?? undefined,
          affiliateNumber: detected.affiliateNumber ?? undefined,
          healthInsurer: detected.healthInsurer ?? undefined,
        },
        { id: doc.userId ?? null, companyId: doc.companyId },
      );
      await this.notifyPatientCreated(doc, patient);
      return { patient, method: 'created', documentNumberMismatch: false };
    } catch (err: any) {
      this.logger.warn(
        `No se pudo crear el paciente del documento #${doc.id}: ${err?.message}`,
      );
      return null;
    }
  }

  /** Sin datos clínicos ni nombre en el texto: la notificación puede salir por canales externos. */
  private async notifyPatientCreated(doc: Document, patient: Patient) {
    await this.notificationsService.dispatch({
      type: 'patient.created_from_document',
      title: '🧑‍⚕️ Paciente nuevo detectado',
      body: 'Se dio de alta un paciente a partir de un documento. Revisá sus datos y confirmá la asociación.',
      companyId: doc.companyId,
      targetUserId: doc.userId ?? null,
      extraData: {
        documentId: doc.id,
        patientId: patient.id,
        link: `/patients/${patient.id}`,
      },
    });
  }

  private emitDocumentUpdated(doc: Document) {
    if (process.env.NODE_ENV === 'test') return;
    (this.notificationsService as any).emitCompanyEvent?.(
      doc.companyId,
      'documents:updated',
      {
        companyId: doc.companyId,
        documentId: doc.id,
        status: doc.status,
        source: doc.source,
        action: 'processed',
      },
    );
  }
}
