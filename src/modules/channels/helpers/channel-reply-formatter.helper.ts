import { Document } from '../../documents/document.model';

export function buildReceiptAckMessage(params: {
  fileName: string;
  documentId: number;
  channelName: 'WhatsApp' | 'Telegram';
}): string {
  return [
    `📥 *Documento recibido exitosamente — HelpScan Salud*`,
    ``,
    `El archivo *${params.fileName}* (#DOC-${params.documentId}) fue recibido por ${params.channelName}, resguardado de forma segura en su bóveda digital y se encuentra *en proceso de análisis OCR e IA esperando validación*.`,
    ``,
    `Le notificaremos automáticamente por este medio cuando finalice la extracción de datos.`,
  ].join('\n');
}

export function buildDuplicateNoticeMessage(params: {
  fileName: string;
  documentId: number;
}): string {
  return [
    `ℹ️ *Documento ya registrado — HelpScan Salud*`,
    ``,
    `El archivo *${params.fileName}* ya se encontraba almacenado en su bóveda digital (#DOC-${params.documentId}), por lo que no fue necesario volver a procesarlo.`,
  ].join('\n');
}

/**
 * Aviso de fin de análisis. Por privacidad no incluye datos del contenido (pueden ser datos de salud):
 * solo el tipo detectado; el detalle se consulta en el portal.
 */
export function buildOcrCompletedMessage(doc: Document): string {
  const docType = (doc.documentType || 'documento').replace(/_/g, ' ');
  return [
    `✅ *Análisis completado — Esperando validación*`,
    ``,
    `El documento *${doc.originalName}* (#DOC-${doc.id}) fue procesado exitosamente y quedó *pendiente de validación* en el portal.`,
    `• Tipo detectado: ${docType}`,
  ].join('\n');
}

export function buildIngestErrorMessage(params: {
  fileName: string;
  reason: string;
}): string {
  return [
    `⚠️ *No se pudo procesar el documento — HelpScan Salud*`,
    ``,
    `• Archivo: *${params.fileName}*`,
    `• Motivo: ${params.reason}`,
  ].join('\n');
}

export function buildWhatsappReceivedNotification(): string {
  return '📥 Documento recibido en HelpScan Salud';
}

export function buildWhatsappDuplicateNotification(): string {
  return 'ℹ️ Documento ya registrado en HelpScan Salud';
}

export function buildWhatsappIndexedNotification(): string {
  return '✅ Documento indexado en HelpScan Salud';
}
