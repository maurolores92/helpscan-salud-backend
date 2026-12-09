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
import { Company } from '../../companies/company.model';

/**
 * Tipo de documento clínico/administrativo configurable por institución
 * (ej: "Epicrisis", "Protocolo quirúrgico"). La descripción orienta a la IA al clasificar hojas.
 */
@Table({
  timestamps: true,
  tableName: 'clinical_document_types',
  underscored: true,
})
export class ClinicalDocumentType extends Model {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  declare id: number;

  @ForeignKey(() => Company)
  @Column({ type: DataType.INTEGER, allowNull: false, field: 'company_id' })
  declare companyId: number;

  @BelongsTo(() => Company, { foreignKey: 'companyId' })
  declare company: Company;

  @Column({ type: DataType.STRING(120), allowNull: false })
  declare name: string;

  /** Qué contiene la hoja y cómo reconocerla: se usa como pista para la clasificación con IA. */
  @Column({ type: DataType.TEXT, allowNull: true })
  declare description: string | null;

  @Column({
    type: DataType.BOOLEAN,
    allowNull: false,
    defaultValue: true,
    field: 'is_active',
  })
  declare isActive: boolean;
}
