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
import { Company } from '../../companies/company.model';
import { BenefitTypeRequirement } from './benefit-type-requirement.model';

/** Cómo se entrega la documentación de un expediente a la obra social. */
export enum CaseFileOutputMode {
  SINGLE_PDF = 'SINGLE_PDF',
  SEPARATE_FILES = 'SEPARATE_FILES',
}

/**
 * Tipo de prestación (ej: "IOMA – Internación quirúrgica"): define qué tipos de documento
 * se exigen, en qué orden y cómo se entregan para que la obra social pague.
 */
@Table({ timestamps: true, tableName: 'benefit_types', underscored: true })
export class BenefitType extends Model {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  declare id: number;

  @ForeignKey(() => Company)
  @Column({ type: DataType.INTEGER, allowNull: false, field: 'company_id' })
  declare companyId: number;

  @BelongsTo(() => Company, { foreignKey: 'companyId' })
  declare company: Company;

  @Column({ type: DataType.STRING(150), allowNull: false })
  declare name: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare description: string | null;

  @Column({
    type: DataType.STRING(100),
    allowNull: true,
    defaultValue: 'IOMA',
    field: 'health_insurer',
  })
  declare healthInsurer: string | null;

  @Column({
    type: DataType.STRING(20),
    allowNull: false,
    defaultValue: CaseFileOutputMode.SINGLE_PDF,
    field: 'output_mode',
  })
  declare outputMode: CaseFileOutputMode;

  @Column({
    type: DataType.BOOLEAN,
    allowNull: false,
    defaultValue: true,
    field: 'is_active',
  })
  declare isActive: boolean;

  @HasMany(() => BenefitTypeRequirement, {
    foreignKey: 'benefitTypeId',
    as: 'requirements',
  })
  declare requirements: BenefitTypeRequirement[];
}
