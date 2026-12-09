import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { AffiliateCondition, PatientDocumentType, PatientSex } from '../patient.model';

const BLOOD_TYPE_PATTERN = /^(A|B|AB|0)[+-]$/;

export class CreatePatientDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  clinicalRecordNumber?: string;

  @IsString()
  @IsNotEmpty({ message: 'El apellido es obligatorio' })
  @MaxLength(100)
  lastName: string;

  @IsString()
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @MaxLength(100)
  firstName: string;

  @IsOptional()
  @IsEnum(PatientDocumentType)
  documentType?: PatientDocumentType;

  @IsString()
  @IsNotEmpty({ message: 'El número de documento es obligatorio' })
  @MaxLength(30)
  documentNumber: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{2}-?\d{8}-?\d$/, { message: 'El CUIL debe tener 11 dígitos (ej: 20-12345678-3)' })
  cuil?: string;

  @IsOptional()
  @IsDateString({}, { message: 'La fecha de nacimiento no es válida' })
  birthDate?: string;

  @IsOptional()
  @IsEnum(PatientSex)
  sex?: PatientSex;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string;

  @IsOptional()
  @IsEmail({}, { message: 'El email no es válido' })
  @MaxLength(150)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  province?: string;

  @IsOptional()
  @IsString()
  @MaxLength(15)
  postalCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  emergencyContactName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  emergencyContactRelationship?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  emergencyContactPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  healthInsurer?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  affiliateNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  insurancePlan?: string;

  @IsOptional()
  @IsEnum(AffiliateCondition)
  affiliateCondition?: AffiliateCondition;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  holderName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  holderAffiliateNumber?: string;

  @IsOptional()
  @IsString()
  @Matches(BLOOD_TYPE_PATTERN, { message: 'Grupo sanguíneo inválido (ej: A+, 0-, AB+)' })
  bloodType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  allergies?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  medicalHistory?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  usualMedication?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  primaryPhysician?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
