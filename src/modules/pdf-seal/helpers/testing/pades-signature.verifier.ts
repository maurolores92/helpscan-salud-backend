import { createHash } from 'crypto';
import * as forge from 'node-forge';

export interface PadesVerification {
  digestMatches: boolean;
  signatureValid: boolean;
  coversWholeFile: boolean;
  signerCommonName: string | null;
  signatureCount: number;
}

/**
 * Verificación mínima (solo para tests) de la última firma CMS de un PDF:
 * que el hash firmado coincida con los bytes cubiertos y que la firma valide con el certificado.
 */
export const verifyLastPadesSignature = (pdf: Buffer): PadesVerification => {
  const text = pdf.toString('latin1');
  const ranges = [
    ...text.matchAll(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g),
  ];
  const [start, firstLength, secondStart, secondLength] = ranges[
    ranges.length - 1
  ]
    .slice(1)
    .map(Number);

  const signedBytes = Buffer.concat([
    pdf.subarray(start, start + firstLength),
    pdf.subarray(secondStart, secondStart + secondLength),
  ]);
  const hex = text
    .slice(start + firstLength + 1, secondStart - 1)
    .replace(/(00)+$/, '');
  const message = forge.pkcs7.messageFromAsn1(
    forge.asn1.fromDer(Buffer.from(hex, 'hex').toString('binary'), false),
  ) as any;

  const attributes = message.rawCapture.authenticatedAttributes;
  const digestAttribute = attributes.find(
    (attribute: any) =>
      forge.asn1.derToOid(attribute.value[0].value) ===
      forge.pki.oids.messageDigest,
  );
  const signedDigest = Buffer.from(
    digestAttribute.value[1].value[0].value,
    'binary',
  ).toString('hex');
  const attributeSet = forge.asn1.create(
    forge.asn1.Class.UNIVERSAL,
    forge.asn1.Type.SET,
    true,
    attributes,
  );
  const attributesDigest = forge.md.sha256
    .create()
    .update(forge.asn1.toDer(attributeSet).getBytes());
  const certificate = message.certificates[0];

  return {
    digestMatches:
      signedDigest === createHash('sha256').update(signedBytes).digest('hex'),
    signatureValid: certificate.publicKey.verify(
      attributesDigest.digest().getBytes(),
      message.rawCapture.signature,
    ),
    coversWholeFile: secondStart + secondLength === pdf.length,
    signerCommonName: certificate.subject.getField('CN')?.value ?? null,
    signatureCount: ranges.length,
  };
};
