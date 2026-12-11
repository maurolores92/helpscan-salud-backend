import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { requireTenantCompanyId } from '../../common/utils/tenant-scope.util';
import { AuditAction } from '../audit/audit.model';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreatePatientDto } from './dto/create-patient.dto';
import { QueryPatientDto } from './dto/query-patient.dto';
import { UpdatePatientDto } from './dto/update-patient.dto';
import { normalizePatientInput } from './helpers/patient-data.normalizer';
import { buildPatientListWhere } from './helpers/patient-search.helper';
import { Patient } from './patient.model';

const AUDIT_ENTITY = 'Patient';

/** Columnas del listado: se omiten los datos clínicos sensibles, que solo viajan en el detalle. */
const LIST_ATTRIBUTES = [
  'id',
  'clinicalRecordNumber',
  'lastName',
  'firstName',
  'documentType',
  'documentNumber',
  'birthDate',
  'sex',
  'phone',
  'healthInsurer',
  'affiliateNumber',
  'affiliateCondition',
  'isActive',
  'createdAt',
  'updatedAt',
];

const fullName = (patient: Pick<Patient, 'lastName' | 'firstName'>) =>
  `${patient.lastName}, ${patient.firstName}`;

/** Alta, consulta, edición y baja lógica de pacientes de la institución (aislado por `companyId`). */
@Injectable()
export class PatientsService {
  constructor(
    @InjectModel(Patient) private readonly patientModel: typeof Patient,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async findAll(query: QueryPatientDto, user: any) {
    const companyId = requireTenantCompanyId(user);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const { rows, count } = await this.patientModel.findAndCountAll({
      where: buildPatientListWhere(companyId, query),
      attributes: LIST_ATTRIBUTES,
      order: [
        ['lastName', 'ASC'],
        ['firstName', 'ASC'],
      ],
      limit,
      offset: (page - 1) * limit,
    });

    return { data: rows, total: count, page, limit };
  }

  /** Detalle completo. Se audita la consulta por tratarse de datos de salud. */
  async findById(id: number, user: any): Promise<Patient> {
    const patient = await this.findOwned(id, requireTenantCompanyId(user));

    await this.auditService.log({
      action: AuditAction.READ,
      entity: AUDIT_ENTITY,
      entityId: patient.id,
      patientId: patient.id,
      companyId: patient.companyId,
      userId: user?.id,
      description: `Consulta de la ficha del paciente ${fullName(patient)}`,
    });

    return patient;
  }

  async create(dto: CreatePatientDto, user: any): Promise<Patient> {
    const companyId = requireTenantCompanyId(user);
    const data = normalizePatientInput(dto);
    await this.assertUniqueIdentifiers(companyId, data);

    const patient = await this.patientModel.create({
      ...data,
      companyId,
      createdByUserId: user?.id ?? null,
      updatedByUserId: user?.id ?? null,
    });

    await this.auditService.log({
      action: AuditAction.CREATE,
      entity: AUDIT_ENTITY,
      entityId: patient.id,
      patientId: patient.id,
      companyId,
      userId: user?.id,
      payload: {
        patientId: patient.id,
        name: fullName(patient),
        documentNumber: patient.documentNumber,
      },
    });

    return patient;
  }

  async update(id: number, dto: UpdatePatientDto, user: any): Promise<Patient> {
    const companyId = requireTenantCompanyId(user);
    const patient = await this.findOwned(id, companyId);
    const data = normalizePatientInput(dto);
    await this.assertUniqueIdentifiers(
      companyId,
      { ...patient.get(), ...data },
      patient.id,
    );

    const changedFields = Object.keys(data).filter(
      (key) => patient.get(key) !== data[key as keyof UpdatePatientDto],
    );
    await patient.update({ ...data, updatedByUserId: user?.id ?? null });

    await this.auditService.log({
      action: AuditAction.UPDATE,
      entity: AUDIT_ENTITY,
      entityId: patient.id,
      patientId: patient.id,
      companyId,
      userId: user?.id,
      payload: { patientId: patient.id, changedFields },
    });

    return patient;
  }

  /** Baja lógica: la ficha queda conservada para trazabilidad de la historia clínica. */
  async remove(id: number, user: any): Promise<{ success: boolean }> {
    const companyId = requireTenantCompanyId(user);
    const patient = await this.findOwned(id, companyId);
    const name = fullName(patient);
    await patient.destroy();

    await this.auditService.log({
      action: AuditAction.DELETE,
      entity: AUDIT_ENTITY,
      entityId: id,
      patientId: id,
      companyId,
      userId: user?.id,
      payload: { patientId: id, name },
    });

    await this.notificationsService.dispatch({
      type: 'patient.deleted',
      title: '🗑️ Paciente eliminado',
      body: `Se eliminó la ficha del paciente ${name}`,
      companyId,
      actorUser: user?.id ? { id: user.id } : null,
      extraData: { patientId: id, link: '/patients' },
    });

    return { success: true };
  }

  private async findOwned(id: number, companyId: number): Promise<Patient> {
    const patient = await this.patientModel.findOne({
      where: { id, companyId },
    });
    if (!patient)
      throw new NotFoundException('Paciente no encontrado o no autorizado');

    return patient;
  }

  /** Evita duplicar documento o N° de historia clínica dentro de la misma institución. */
  private async assertUniqueIdentifiers(
    companyId: number,
    data: Partial<CreatePatientDto>,
    excludeId?: number,
  ): Promise<void> {
    const excludeSelf = excludeId ? { id: { [Op.ne]: excludeId } } : {};

    if (data.documentNumber) {
      const duplicate = await this.patientModel.findOne({
        where: {
          companyId,
          documentType: data.documentType ?? 'DNI',
          documentNumber: data.documentNumber,
          ...excludeSelf,
        },
        attributes: ['id'],
      });
      if (duplicate)
        throw new ConflictException('Ya existe un paciente con ese documento');
    }

    if (data.clinicalRecordNumber) {
      const duplicate = await this.patientModel.findOne({
        where: {
          companyId,
          clinicalRecordNumber: data.clinicalRecordNumber,
          ...excludeSelf,
        },
        attributes: ['id'],
      });
      if (duplicate)
        throw new ConflictException(
          'Ya existe un paciente con ese N° de historia clínica',
        );
    }
  }
}
