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
import { ClinicalDocumentType } from '../benefit-types/models/clinical-document-type.model';
import { Patient } from '../patients/patient.model';
import { Users } from '../users/users.model';
import type { DetectedPatientData } from './extraction/detected-patient.parser';
import type { PatientMatchInfo } from './helpers/patient-match.helper';

export enum DocumentSource {
  APP_UPLOAD = 'APP_UPLOAD',
  FTP = 'FTP',
  EMAIL = 'EMAIL',
  WHATSAPP = 'WHATSAPP',
  TELEGRAM = 'TELEGRAM',
}

export enum DocumentStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  PENDING_APPROVAL = 'PENDING_APPROVAL',
  VALIDATED = 'VALIDATED',
  PROCESSED = 'PROCESSED',
  REJECTED = 'REJECTED',
  ERROR = 'ERROR',
}

export const DocumentStatusInfo = {
  [DocumentStatus.PENDING]: {
    value: DocumentStatus.PENDING,
    label: 'En Cola OCR',
    color: 'secondary',
  },
  [DocumentStatus.PROCESSING]: {
    value: DocumentStatus.PROCESSING,
    label: 'Extrayendo con IA',
    color: 'info',
  },
  [DocumentStatus.PENDING_APPROVAL]: {
    value: DocumentStatus.PENDING_APPROVAL,
    label: 'Pendiente de Aprobación',
    color: 'warning',
  },
  [DocumentStatus.VALIDATED]: {
    value: DocumentStatus.VALIDATED,
    label: 'Validado',
    color: 'success',
  },
  [DocumentStatus.PROCESSED]: {
    value: DocumentStatus.PROCESSED,
    label: 'Procesado',
    color: 'success',
  },
  [DocumentStatus.REJECTED]: {
    value: DocumentStatus.REJECTED,
    label: 'Rechazado',
    color: 'error',
  },
  [DocumentStatus.ERROR]: {
    value: DocumentStatus.ERROR,
    label: 'Error',
    color: 'error',
  },
};

/**
 * Documento recibido por la compañía (carga manual, FTP, Email, WhatsApp o Telegram).
 * Modelo genérico: los datos específicos del dominio se guardan en `extractedData` (JSONB libre).
 */
/** Hojas tomadas de un documento de origen. */
export interface DocumentSourcePart {
  documentId: number;
  pages: number[];
}

/** Datos de la firma electrónica de un documento (o heredada del lote firmado del que se separó). */
/** Firma estampada en una hoja del PDF. */
export interface PageSignature {
  /** Hoja (1-based) de este documento donde está la firma. */
  page: number;
  signerName: string;
  signerUserId: number | null;
  signedAt: string;
  /** Documento firmado del que se copió la hoja (al separar hojas o generar documentos). */
  inheritedFromDocumentId?: number;
}

/** Firmas electrónicas del documento. `signerName`/`signedAt` resumen la última firma. */
export interface DocumentSignatureInfo {
  signerName: string;
  signedAt: string;
  /** Firmas por hoja. Ausente en las firmas anteriores a la firma por hoja (usar `page`). */
  pages?: PageSignature[];
  /** @deprecated Hoja de la firma única, previo a la firma por hoja. */
  page?: number;
  /** SHA-256 del PDF sellado. */
  sha256: string;
  certificateSubject: string;
  /** Documento firmado del que proviene, si este se obtuvo al separar sus hojas. */
  inheritedFromDocumentId?: number;
}

@Table({
  timestamps: true,
  tableName: 'documents',
  underscored: true,
})
export class Document extends Model {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  declare id: number;

  @ForeignKey(() => Company)
  @Column({ type: DataType.INTEGER, allowNull: false, field: 'company_id' })
  declare companyId: number;

  @BelongsTo(() => Company, { foreignKey: 'companyId' })
  declare company: Company;

  @ForeignKey(() => Users)
  @Column({ type: DataType.INTEGER, allowNull: true, field: 'user_id' })
  declare userId: number | null;

  @BelongsTo(() => Users, { foreignKey: 'userId', constraints: false })
  declare user: Users | null;

  /** Paciente al que pertenece el documento; se asigna al adjuntarlo a un expediente. */
  @ForeignKey(() => Patient)
  @Column({
    type: DataType.INTEGER,
    allowNull: true,
    field: 'patient_id',
    onDelete: 'SET NULL',
  })
  declare patientId: number | null;

  @BelongsTo(() => Patient, { foreignKey: 'patientId', as: 'patient' })
  declare patient: Patient | null;

  /** Paciente sugerido (detectado por la IA o creado a partir del documento). El usuario lo confirma. */
  @ForeignKey(() => Patient)
  @Column({
    type: DataType.INTEGER,
    allowNull: true,
    field: 'suggested_patient_id',
    onDelete: 'SET NULL',
  })
  declare suggestedPatientId: number | null;

  @BelongsTo(() => Patient, {
    foreignKey: 'suggestedPatientId',
    as: 'suggestedPatient',
    constraints: false,
  })
  declare suggestedPatient: Patient | null;

  /** Cómo se encontró el paciente sugerido (ver `PatientMatchInfo`). */
  @Column({ type: DataType.JSONB, allowNull: true, field: 'patient_match' })
  declare patientMatch: PatientMatchInfo | null;

  /** Datos del paciente que la IA leyó en el documento. */
  @Column({ type: DataType.JSONB, allowNull: true, field: 'detected_patient' })
  declare detectedPatient: DetectedPatientData | null;

  /** PDF original del que se separó este documento (separación por páginas). */
  @ForeignKey(() => Document)
  @Column({
    type: DataType.INTEGER,
    allowNull: true,
    field: 'parent_document_id',
    onDelete: 'SET NULL',
  })
  declare parentDocumentId: number | null;

  /** Páginas del PDF original (base 1, en el orden en que se armó este documento). */
  @Column({
    type: DataType.ARRAY(DataType.INTEGER),
    allowNull: true,
    field: 'source_pages',
  })
  declare sourcePages: number[] | null;

  /**
   * Hojas de cada documento de origen con las que se armó este documento (también cuando vienen
   * de varios lotes). Permite saber qué hojas de un lote ya quedaron clasificadas.
   */
  @Column({ type: DataType.JSONB, allowNull: true, field: 'source_parts' })
  declare sourceParts: DocumentSourcePart[] | null;

  /**
   * Hojas descartadas del lote (base 1): en blanco, separadores o duplicadas. El PDF no se modifica;
   * no se asocian a expedientes y cuentan como resueltas para la bandeja "Por clasificar".
   */
  @Column({
    type: DataType.ARRAY(DataType.INTEGER),
    allowNull: true,
    field: 'discarded_pages',
  })
  declare discardedPages: number[] | null;

  /** Firma electrónica: si tiene valor, el PDF está sellado y no admite cambios. */
  @Column({ type: DataType.DATE, allowNull: true, field: 'signed_at' })
  declare signedAt: Date | null;

  @Column({ type: DataType.INTEGER, allowNull: true, field: 'signed_by_user_id' })
  declare signedByUserId: number | null;

  @Column({ type: DataType.JSONB, allowNull: true, field: 'signature_info' })
  declare signatureInfo: DocumentSignatureInfo | null;

  /** Tipo de documento clínico asignado (manualmente o sugerido por IA). */
  @ForeignKey(() => ClinicalDocumentType)
  @Column({
    type: DataType.INTEGER,
    allowNull: true,
    field: 'clinical_document_type_id',
    onDelete: 'SET NULL',
  })
  declare clinicalDocumentTypeId: number | null;

  @BelongsTo(() => ClinicalDocumentType, {
    foreignKey: 'clinicalDocumentTypeId',
    as: 'clinicalDocumentType',
  })
  declare clinicalDocumentType: ClinicalDocumentType | null;

  @Column({
    type: DataType.STRING(255),
    allowNull: false,
    field: 'original_name',
  })
  declare originalName: string;

  @Column({ type: DataType.STRING(255), allowNull: false, field: 'file_name' })
  declare fileName: string;

  @Column({ type: DataType.STRING(500), allowNull: false, field: 'file_path' })
  declare filePath: string;

  @Column({ type: DataType.BIGINT, allowNull: false, field: 'file_size' })
  declare fileSize: number;

  @Column({
    type: DataType.STRING(100),
    allowNull: false,
    defaultValue: 'application/pdf',
    field: 'mime_type',
  })
  declare mimeType: string;

  @Column({ type: DataType.STRING(64), allowNull: true, field: 'file_hash' })
  declare fileHash: string | null;

  @Column({ type: DataType.INTEGER, allowNull: true, field: 'page_count' })
  declare pageCount: number | null;

  @Column({
    type: DataType.STRING(20),
    allowNull: false,
    defaultValue: DocumentSource.APP_UPLOAD,
  })
  declare source: DocumentSource;

  @Column({ type: DataType.INTEGER, allowNull: true, field: 'source_email_id' })
  declare sourceEmailId: number | null;

  @Column({ type: DataType.INTEGER, allowNull: true, field: 'ftp_device_id' })
  declare ftpDeviceId: number | null;

  @Column({
    type: DataType.STRING(120),
    allowNull: true,
    field: 'ftp_device_name',
  })
  declare ftpDeviceName: string | null;

  @Column({
    type: DataType.STRING(20),
    allowNull: false,
    defaultValue: DocumentStatus.PENDING,
  })
  declare status: DocumentStatus;

  /** Tipo de documento inferido por la IA o corregido por el usuario (texto libre). */
  @Column({
    type: DataType.STRING(80),
    allowNull: true,
    field: 'document_type',
  })
  declare documentType: string | null;

  /** Título descriptivo breve del documento. */
  @Column({ type: DataType.STRING(255), allowNull: true })
  declare title: string | null;

  /** Resumen breve del contenido. */
  @Column({ type: DataType.TEXT, allowNull: true })
  declare summary: string | null;

  /** Fecha principal del documento (emisión, estudio, consulta, etc.). */
  @Column({ type: DataType.DATEONLY, allowNull: true, field: 'document_date' })
  declare documentDate: string | null;

  @Column({ type: DataType.JSONB, allowNull: true, defaultValue: [] })
  declare tags: string[] | null;

  /** Datos clave extraídos en formato libre (clave-valor), sin esquema fijo. */
  @Column({ type: DataType.JSONB, allowNull: true, field: 'extracted_data' })
  declare extractedData: Record<string, any> | null;

  /** Texto completo extraído (OCR / nativo) para búsqueda. */
  @Column({ type: DataType.TEXT, allowNull: true, field: 'raw_text' })
  declare rawText: string | null;

  /**
   * Texto de cada hoja (índice 0 = hoja 1). En lotes grandes solo trae el encabezado de las hojas escaneadas.
   * Se usa para sugerir cómo separar el PDF y para dar texto a los documentos que salen de él.
   */
  @Column({ type: DataType.JSONB, allowNull: true, field: 'page_texts' })
  declare pageTexts: string[] | null;

  @Column({ type: DataType.FLOAT, allowNull: true, field: 'ai_confidence' })
  declare aiConfidence: number | null;

  @Column({
    type: DataType.STRING(40),
    allowNull: true,
    field: 'extraction_engine',
  })
  declare extractionEngine: string | null;

  @Column({ type: DataType.DATE, allowNull: true, field: 'processed_at' })
  declare processedAt: Date | null;

  @Column({ type: DataType.TEXT, allowNull: true, field: 'error_message' })
  declare errorMessage: string | null;

  @Column({
    type: DataType.INTEGER,
    allowNull: true,
    field: 'validated_by_user_id',
  })
  declare validatedByUserId: number | null;

  /** Usuario que validó (o rechazó) el documento. */
  @BelongsTo(() => Users, {
    foreignKey: 'validatedByUserId',
    as: 'validatedBy',
    constraints: false,
  })
  declare validatedBy: Users | null;

  @Column({ type: DataType.DATE, allowNull: true, field: 'validated_at' })
  declare validatedAt: Date | null;

  @Column({ type: DataType.TEXT, allowNull: true, field: 'validation_notes' })
  declare validationNotes: string | null;

  @Column(DataType.VIRTUAL)
  get statusInfo() {
    return (
      DocumentStatusInfo[this.getDataValue('status') as DocumentStatus] ||
      DocumentStatusInfo[DocumentStatus.PENDING]
    );
  }
}
