import {
  AutoIncrement,
  BelongsTo,
  Column,
  DataType,
  ForeignKey,
  HasMany,
  Model,
  PrimaryKey,
  Table,
} from 'sequelize-typescript';
import { BenefitType } from '../../benefit-types/models/benefit-type.model';
import { Company } from '../../companies/company.model';
import { Patient } from '../../patients/patient.model';
import { CaseFileDocument } from './case-file-document.model';

export enum CaseFileStatus {
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETE = 'COMPLETE',
}

/**
 * Expediente: agrupa la documentación de UN paciente para UNA prestación,
 * y controla el checklist de requisitos del tipo de prestación.
 */
@Table({ timestamps: true, tableName: 'case_files', underscored: true })
export class CaseFile extends Model {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  declare id: number;

  @ForeignKey(() => Company)
  @Column({ type: DataType.INTEGER, allowNull: false, field: 'company_id' })
  declare companyId: number;

  @BelongsTo(() => Company, { foreignKey: 'companyId' })
  declare company: Company;

  @ForeignKey(() => Patient)
  @Column({
    type: DataType.INTEGER,
    allowNull: false,
    field: 'patient_id',
    onDelete: 'RESTRICT',
  })
  declare patientId: number;

  @BelongsTo(() => Patient, { foreignKey: 'patientId', as: 'patient' })
  declare patient: Patient;

  @ForeignKey(() => BenefitType)
  @Column({
    type: DataType.INTEGER,
    allowNull: false,
    field: 'benefit_type_id',
    onDelete: 'RESTRICT',
  })
  declare benefitTypeId: number;

  @BelongsTo(() => BenefitType, {
    foreignKey: 'benefitTypeId',
    as: 'benefitType',
  })
  declare benefitType: BenefitType;

  @Column({
    type: DataType.DATEONLY,
    allowNull: true,
    field: 'service_date_from',
  })
  declare serviceDateFrom: string | null;

  @Column({
    type: DataType.DATEONLY,
    allowNull: true,
    field: 'service_date_to',
  })
  declare serviceDateTo: string | null;

  /** N° de autorización emitido por la obra social. */
  @Column({
    type: DataType.STRING(60),
    allowNull: true,
    field: 'authorization_number',
  })
  declare authorizationNumber: string | null;

  @Column({
    type: DataType.STRING(20),
    allowNull: false,
    defaultValue: CaseFileStatus.IN_PROGRESS,
  })
  declare status: CaseFileStatus;

  @Column({ type: DataType.DATE, allowNull: true, field: 'completed_at' })
  declare completedAt: Date | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare notes: string | null;

  @Column({
    type: DataType.INTEGER,
    allowNull: true,
    field: 'created_by_user_id',
  })
  declare createdByUserId: number | null;

  @Column({
    type: DataType.INTEGER,
    allowNull: true,
    field: 'updated_by_user_id',
  })
  declare updatedByUserId: number | null;

  @HasMany(() => CaseFileDocument, {
    foreignKey: 'caseFileId',
    as: 'attachments',
  })
  declare attachments: CaseFileDocument[];
}
