import {
  AutoIncrement,
  BelongsTo,
  Column,
  DataType,
  ForeignKey,
  Model,
  PrimaryKey,
  Table,
} from 'sequelize-typescript';
import { Company } from '../companies/company.model';

export enum PatientDocumentType {
  DNI = 'DNI',
  LC = 'LC',
  LE = 'LE',
  PASSPORT = 'PASAPORTE',
  OTHER = 'OTRO',
}

/** Sexo según consta en el DNI (Ley 26.743 admite la opción X). */
export enum PatientSex {
  FEMALE = 'F',
  MALE = 'M',
  X = 'X',
}

export enum AffiliateCondition {
  HOLDER = 'TITULAR',
  DEPENDENT = 'FAMILIAR',
}

export const DEFAULT_HEALTH_INSURER = 'IOMA';

/**
 * Paciente de una institución (tenant). Los datos de salud son sensibles (Ley 25.326):
 * el borrado es lógico (`paranoid`) para conservar la trazabilidad de la historia clínica (Ley 26.529).
 */
@Table({ timestamps: true, paranoid: true, tableName: 'patients', underscored: true })
export class Patient extends Model {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  declare id: number;

  @ForeignKey(() => Company)
  @Column({ type: DataType.INTEGER, allowNull: false, field: 'company_id' })
  declare companyId: number;

  @BelongsTo(() => Company, { foreignKey: 'companyId' })
  declare company: Company;

  // ── Identificación ─────────────────────────────────────────────
  @Column({ type: DataType.STRING(50), allowNull: true, field: 'clinical_record_number' })
  declare clinicalRecordNumber: string | null;

  @Column({ type: DataType.STRING(100), allowNull: false, field: 'last_name' })
  declare lastName: string;

  @Column({ type: DataType.STRING(100), allowNull: false, field: 'first_name' })
  declare firstName: string;

  @Column({
    type: DataType.STRING(20),
    allowNull: false,
    defaultValue: PatientDocumentType.DNI,
    field: 'document_type',
  })
  declare documentType: PatientDocumentType;

  @Column({ type: DataType.STRING(30), allowNull: false, field: 'document_number' })
  declare documentNumber: string;

  @Column({ type: DataType.STRING(20), allowNull: true })
  declare cuil: string | null;

  @Column({ type: DataType.DATEONLY, allowNull: true, field: 'birth_date' })
  declare birthDate: string | null;

  @Column({ type: DataType.STRING(1), allowNull: true })
  declare sex: PatientSex | null;

  // ── Contacto ───────────────────────────────────────────────────
  @Column({ type: DataType.STRING(50), allowNull: true })
  declare phone: string | null;

  @Column({ type: DataType.STRING(150), allowNull: true })
  declare email: string | null;

  @Column({ type: DataType.STRING(255), allowNull: true })
  declare address: string | null;

  @Column({ type: DataType.STRING(120), allowNull: true })
  declare city: string | null;

  @Column({ type: DataType.STRING(80), allowNull: true })
  declare province: string | null;

  @Column({ type: DataType.STRING(15), allowNull: true, field: 'postal_code' })
  declare postalCode: string | null;

  @Column({ type: DataType.STRING(150), allowNull: true, field: 'emergency_contact_name' })
  declare emergencyContactName: string | null;

  @Column({ type: DataType.STRING(60), allowNull: true, field: 'emergency_contact_relationship' })
  declare emergencyContactRelationship: string | null;

  @Column({ type: DataType.STRING(50), allowNull: true, field: 'emergency_contact_phone' })
  declare emergencyContactPhone: string | null;

  // ── Cobertura ──────────────────────────────────────────────────
  @Column({
    type: DataType.STRING(100),
    allowNull: true,
    defaultValue: DEFAULT_HEALTH_INSURER,
    field: 'health_insurer',
  })
  declare healthInsurer: string | null;

  @Column({ type: DataType.STRING(50), allowNull: true, field: 'affiliate_number' })
  declare affiliateNumber: string | null;

  @Column({ type: DataType.STRING(100), allowNull: true, field: 'insurance_plan' })
  declare insurancePlan: string | null;

  @Column({ type: DataType.STRING(20), allowNull: true, field: 'affiliate_condition' })
  declare affiliateCondition: AffiliateCondition | null;

  @Column({ type: DataType.STRING(200), allowNull: true, field: 'holder_name' })
  declare holderName: string | null;

  @Column({ type: DataType.STRING(50), allowNull: true, field: 'holder_affiliate_number' })
  declare holderAffiliateNumber: string | null;

  // ── Datos clínicos básicos ─────────────────────────────────────
  @Column({ type: DataType.STRING(10), allowNull: true, field: 'blood_type' })
  declare bloodType: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare allergies: string | null;

  @Column({ type: DataType.TEXT, allowNull: true, field: 'medical_history' })
  declare medicalHistory: string | null;

  @Column({ type: DataType.TEXT, allowNull: true, field: 'usual_medication' })
  declare usualMedication: string | null;

  @Column({ type: DataType.STRING(150), allowNull: true, field: 'primary_physician' })
  declare primaryPhysician: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare notes: string | null;

  // ── Estado y trazabilidad ──────────────────────────────────────
  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: true, field: 'is_active' })
  declare isActive: boolean;

  @Column({ type: DataType.INTEGER, allowNull: true, field: 'created_by_user_id' })
  declare createdByUserId: number | null;

  @Column({ type: DataType.INTEGER, allowNull: true, field: 'updated_by_user_id' })
  declare updatedByUserId: number | null;
}
