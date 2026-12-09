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
import { BenefitTypeRequirement } from '../../benefit-types/models/benefit-type-requirement.model';
import { Document } from '../../documents/document.model';
import { CaseFile } from './case-file.model';

/**
 * Documento adjuntado a un requisito del expediente.
 * Si `pages` tiene valor, es una selección de hojas de un lote escaneado (`documentId` = lote original)
 * que todavía no se generó como documento propio: cuenta para el checklist y se convierte
 * en documento al "Generar documentos" del expediente.
 */
@Table({
  timestamps: true,
  tableName: 'case_file_documents',
  underscored: true,
})
export class CaseFileDocument extends Model {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  declare id: number;

  @ForeignKey(() => CaseFile)
  @Column({
    type: DataType.INTEGER,
    allowNull: false,
    field: 'case_file_id',
    onDelete: 'CASCADE',
  })
  declare caseFileId: number;

  @BelongsTo(() => CaseFile, { foreignKey: 'caseFileId' })
  declare caseFile: CaseFile;

  @ForeignKey(() => BenefitTypeRequirement)
  @Column({
    type: DataType.INTEGER,
    allowNull: false,
    field: 'requirement_id',
    onDelete: 'RESTRICT',
  })
  declare requirementId: number;

  @BelongsTo(() => BenefitTypeRequirement, {
    foreignKey: 'requirementId',
    as: 'requirement',
  })
  declare requirement: BenefitTypeRequirement;

  @ForeignKey(() => Document)
  @Column({
    type: DataType.INTEGER,
    allowNull: false,
    field: 'document_id',
    onDelete: 'CASCADE',
  })
  declare documentId: number;

  @BelongsTo(() => Document, { foreignKey: 'documentId', as: 'document' })
  declare document: Document;

  /** Orden dentro del requisito (cuando admite varios documentos). */
  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 1 })
  declare position: number;

  @Column({ type: DataType.INTEGER, allowNull: true, field: 'page_from' })
  declare pageFrom: number | null;

  @Column({ type: DataType.INTEGER, allowNull: true, field: 'page_to' })
  declare pageTo: number | null;

  /** Hojas (base 1, en orden) del documento origen. `null` = documento completo ya generado. */
  @Column({ type: DataType.JSONB, allowNull: true })
  declare pages: number[] | null;

  /** Título opcional para el documento que se generará con las hojas. */
  @Column({ type: DataType.STRING(200), allowNull: true })
  declare title: string | null;

  @Column({
    type: DataType.INTEGER,
    allowNull: true,
    field: 'attached_by_user_id',
  })
  declare attachedByUserId: number | null;
}
