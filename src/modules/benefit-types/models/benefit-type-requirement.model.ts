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
import { BenefitType } from './benefit-type.model';
import { ClinicalDocumentType } from './clinical-document-type.model';

/** Requisito de un tipo de prestación: un tipo de documento en una posición del orden de entrega. */
@Table({
  timestamps: true,
  tableName: 'benefit_type_requirements',
  underscored: true,
})
export class BenefitTypeRequirement extends Model {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  declare id: number;

  @ForeignKey(() => BenefitType)
  @Column({
    type: DataType.INTEGER,
    allowNull: false,
    field: 'benefit_type_id',
    onDelete: 'CASCADE',
  })
  declare benefitTypeId: number;

  @BelongsTo(() => BenefitType, { foreignKey: 'benefitTypeId' })
  declare benefitType: BenefitType;

  @ForeignKey(() => ClinicalDocumentType)
  @Column({
    type: DataType.INTEGER,
    allowNull: false,
    field: 'document_type_id',
    onDelete: 'RESTRICT',
  })
  declare documentTypeId: number;

  @BelongsTo(() => ClinicalDocumentType, {
    foreignKey: 'documentTypeId',
    as: 'documentType',
  })
  declare documentType: ClinicalDocumentType;

  /** Orden de entrega (1 = primero). */
  @Column({ type: DataType.INTEGER, allowNull: false })
  declare position: number;

  @Column({
    type: DataType.BOOLEAN,
    allowNull: false,
    defaultValue: true,
    field: 'is_required',
  })
  declare isRequired: boolean;

  /** Admite más de un documento para este requisito (ej: evoluciones diarias). */
  @Column({
    type: DataType.BOOLEAN,
    allowNull: false,
    defaultValue: false,
    field: 'allow_multiple',
  })
  declare allowMultiple: boolean;

  @Column({ type: DataType.STRING(255), allowNull: true })
  declare notes: string | null;
}
