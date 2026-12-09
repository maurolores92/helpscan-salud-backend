import { CaseFileOutputMode } from '../models/benefit-type.model';

/**
 * Catálogo sugerido de tipos de documento y tipos de prestación para IOMA.
 * Es un punto de partida aproximado basado en la documentación habitual de facturación
 * a obras sociales: cada institución debe validarlo con su área de facturación y editarlo.
 */

export interface DefaultDocumentType {
  key: string;
  name: string;
  description: string;
}

export interface DefaultRequirement {
  documentKey: string;
  isRequired?: boolean;
  allowMultiple?: boolean;
}

export interface DefaultBenefitType {
  name: string;
  description: string;
  outputMode: CaseFileOutputMode;
  requirements: DefaultRequirement[];
}

export const DEFAULT_DOCUMENT_TYPES: DefaultDocumentType[] = [
  {
    key: 'authorization',
    name: 'Autorización de la obra social',
    description:
      'Orden o autorización previa emitida por IOMA: número de autorización, prestación autorizada, fechas y sello.',
  },
  {
    key: 'membership',
    name: 'Credencial / constancia de afiliación',
    description:
      'Credencial de IOMA o constancia de afiliación vigente con número de afiliado.',
  },
  {
    key: 'id_card',
    name: 'DNI del paciente',
    description: 'Copia del documento nacional de identidad, frente y dorso.',
  },
  {
    key: 'medical_order',
    name: 'Orden / prescripción médica',
    description:
      'Orden firmada y sellada por el profesional que indica la práctica, estudio o internación, con diagnóstico.',
  },
  {
    key: 'admission_record',
    name: 'Historia clínica de ingreso',
    description:
      'Anamnesis, antecedentes, examen físico y diagnóstico presuntivo al ingreso.',
  },
  {
    key: 'progress_notes',
    name: 'Evoluciones médicas',
    description:
      'Notas de evolución diaria del paciente, con fecha, firma y sello del médico.',
  },
  {
    key: 'nursing_sheet',
    name: 'Hoja de indicaciones y enfermería',
    description:
      'Indicaciones médicas, controles de signos vitales y registros de enfermería.',
  },
  {
    key: 'discharge_summary',
    name: 'Epicrisis / resumen de alta',
    description:
      'Resumen al alta: motivo de ingreso, diagnóstico de egreso, tratamiento realizado y recomendaciones.',
  },
  {
    key: 'surgical_report',
    name: 'Protocolo quirúrgico',
    description:
      'Descripción de la cirugía: técnica, equipo quirúrgico, hallazgos, fecha y hora de inicio y fin.',
  },
  {
    key: 'anesthesia_record',
    name: 'Registro anestésico',
    description:
      'Hoja de anestesia con técnica, drogas administradas, monitoreo y tiempos.',
  },
  {
    key: 'informed_consent',
    name: 'Consentimiento informado',
    description:
      'Consentimiento firmado por el paciente o su responsable para la práctica o cirugía.',
  },
  {
    key: 'study_report',
    name: 'Informe de estudios complementarios',
    description:
      'Informes de laboratorio, diagnóstico por imágenes u otros estudios, firmados por el profesional.',
  },
  {
    key: 'supplies_detail',
    name: 'Detalle de medicamentos y descartables',
    description:
      'Listado de medicación, insumos y descartables utilizados, con cantidades.',
  },
  {
    key: 'attendance_sheet',
    name: 'Planilla de asistencia / sesiones',
    description:
      'Registro de sesiones realizadas con fecha y firma del paciente (kinesiología, rehabilitación).',
  },
  {
    key: 'billing_sheet',
    name: 'Planilla de prestaciones / liquidación',
    description:
      'Resumen de las prácticas realizadas, códigos de nomenclador y cantidades a facturar.',
  },
];

const required = (
  documentKey: string,
  allowMultiple = false,
): DefaultRequirement => ({ documentKey, isRequired: true, allowMultiple });
const optional = (
  documentKey: string,
  allowMultiple = false,
): DefaultRequirement => ({ documentKey, isRequired: false, allowMultiple });

export const DEFAULT_BENEFIT_TYPES: DefaultBenefitType[] = [
  {
    name: 'IOMA – Internación clínica',
    description: 'Internación sin intervención quirúrgica.',
    outputMode: CaseFileOutputMode.SINGLE_PDF,
    requirements: [
      required('authorization'),
      required('membership'),
      required('id_card'),
      required('medical_order'),
      required('admission_record'),
      required('progress_notes', true),
      required('nursing_sheet', true),
      optional('study_report', true),
      optional('supplies_detail'),
      required('discharge_summary'),
      required('billing_sheet'),
    ],
  },
  {
    name: 'IOMA – Internación quirúrgica',
    description: 'Internación con cirugía programada o de urgencia.',
    outputMode: CaseFileOutputMode.SINGLE_PDF,
    requirements: [
      required('authorization'),
      required('membership'),
      required('id_card'),
      required('medical_order'),
      required('informed_consent'),
      required('admission_record'),
      required('surgical_report'),
      required('anesthesia_record'),
      required('progress_notes', true),
      optional('study_report', true),
      required('supplies_detail'),
      required('discharge_summary'),
      required('billing_sheet'),
    ],
  },
  {
    name: 'IOMA – Práctica ambulatoria / estudio',
    description:
      'Estudios y prácticas sin internación (imágenes, laboratorio, procedimientos).',
    outputMode: CaseFileOutputMode.SEPARATE_FILES,
    requirements: [
      required('authorization'),
      required('membership'),
      required('medical_order'),
      required('study_report', true),
      optional('billing_sheet'),
    ],
  },
  {
    name: 'IOMA – Consulta médica',
    description: 'Consulta en consultorio externo.',
    outputMode: CaseFileOutputMode.SEPARATE_FILES,
    requirements: [
      optional('authorization'),
      required('membership'),
      required('billing_sheet'),
    ],
  },
  {
    name: 'IOMA – Rehabilitación / kinesiología',
    description: 'Tratamientos por sesiones.',
    outputMode: CaseFileOutputMode.SINGLE_PDF,
    requirements: [
      required('authorization'),
      required('membership'),
      required('medical_order'),
      required('attendance_sheet', true),
      optional('progress_notes', true),
    ],
  },
];
