import { generateKeyPairSync } from 'crypto';
import * as forge from 'node-forge';

const VALIDITY_YEARS = 10;

export const PLATFORM_SEAL_SUBJECT = [
  { name: 'commonName', value: 'HelpScan Salud - Sello de plataforma' },
  { name: 'organizationName', value: 'HelpScan Salud' },
  { name: 'countryName', value: 'AR' },
];

/**
 * Certificado autofirmado de la plataforma (RSA 2048, SHA-256) empaquetado como PKCS#12.
 * Sirve para sellar PDFs y detectar cualquier alteración posterior; no es un certificado
 * de un certificador licenciado (firma digital de la Ley 25.506).
 */
export const generateSelfSignedSealP12 = (passphrase: string): Buffer => {
  // La clave se genera con el crypto nativo de Node: node-forge en JS puro tarda varios segundos.
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const forgePrivateKey = forge.pki.privateKeyFromPem(
    privateKey.export({ type: 'pkcs1', format: 'pem' }).toString(),
  );
  const forgePublicKey = forge.pki.publicKeyFromPem(
    publicKey.export({ type: 'spki', format: 'pem' }).toString(),
  );

  const certificate = forge.pki.createCertificate();
  certificate.publicKey = forgePublicKey;
  certificate.serialNumber = `01${forge.util.bytesToHex(forge.random.getBytesSync(8))}`;
  certificate.validity.notBefore = new Date();
  certificate.validity.notAfter = new Date();
  certificate.validity.notAfter.setFullYear(
    certificate.validity.notBefore.getFullYear() + VALIDITY_YEARS,
  );
  certificate.setSubject(PLATFORM_SEAL_SUBJECT);
  certificate.setIssuer(PLATFORM_SEAL_SUBJECT);
  certificate.setExtensions([
    { name: 'basicConstraints', cA: false },
    { name: 'keyUsage', digitalSignature: true, nonRepudiation: true },
  ]);
  certificate.sign(forgePrivateKey, forge.md.sha256.create());

  const p12 = forge.pkcs12.toPkcs12Asn1(
    forgePrivateKey,
    [certificate],
    passphrase,
    {
      algorithm: '3des',
    },
  );
  return Buffer.from(forge.asn1.toDer(p12).getBytes(), 'binary');
};

/** "CN, O" del certificado del PKCS#12, para mostrar quién emitió el sello. */
export const readP12CertificateSubject = (
  p12: Buffer,
  passphrase: string,
): string => {
  const asn1 = forge.asn1.fromDer(p12.toString('binary'));
  const parsed = forge.pkcs12.pkcs12FromAsn1(asn1, false, passphrase);
  const bags =
    parsed.getBags({ bagType: forge.pki.oids.certBag })[
      forge.pki.oids.certBag
    ] ?? [];
  const subject = bags[0]?.cert?.subject;
  if (!subject) return 'Certificado sin titular';

  return ['CN', 'O']
    .map(
      (field) => (subject.getField(field) as { value?: string } | null)?.value,
    )
    .filter(Boolean)
    .join(', ');
};
