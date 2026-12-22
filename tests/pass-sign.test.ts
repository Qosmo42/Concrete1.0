import { beforeAll, describe, expect, it } from 'vitest';
import forge from 'node-forge';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import {
  buildSignedPass,
  loadSignerConfig,
  PassSignError,
  validatePassPayload,
  type SignerConfig
} from '../tools/pass-sign.mjs';

const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const PASS_JSON = {
  description: 'Дисконтная карта «Тест»',
  organizationName: 'Карточки',
  serialNumber: 'test-serial-1',
  barcodes: [{ format: 'PKBarcodeFormatQR', message: 'HELLO-123', messageEncoding: 'iso-8859-1' }]
};

let config: SignerConfig;
let dir: string;
let certPublicKeyPem: string;

beforeAll(() => {
  const { pki, pkcs12, md, asn1 } = forge;
  const keys = pki.rsa.generateKeyPair(1024);
  const cert = pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date(Date.now() - 86_400_000);
  cert.validity.notAfter = new Date(Date.now() + 86_400_000 * 365);
  const attrs = [{ name: 'commonName', value: 'Pass Type ID: pass.test.cards' }];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, md.sha256.create());

  dir = mkdtempSync(join(tmpdir(), 'kartochki-pass-'));
  const p12Path = join(dir, 'cert.p12');
  const wwdrPath = join(dir, 'wwdr.pem');
  writeFileSync(
    p12Path,
    Buffer.from(asn1.toDer(pkcs12.toPkcs12Asn1(keys.privateKey, [cert], 'secret', { algorithm: '3des' })).getBytes(), 'binary')
  );
  writeFileSync(wwdrPath, pki.certificateToPem(cert));
  certPublicKeyPem = pki.publicKeyToPem(cert.publicKey);

  config = loadSignerConfig({
    PASS_CERT: p12Path,
    PASS_CERT_PASSWORD: 'secret',
    WWDR_CERT: wwdrPath,
    PASS_TYPE_ID: 'pass.test.cards',
    PASS_TEAM_ID: 'ABCDE12345'
  });
});

describe('pass signing', () => {
  it('reports missing environment variables', () => {
    const cfg = loadSignerConfig({});
    expect(cfg.configured).toBe(false);
    expect(cfg.missing).toContain('PASS_CERT');
    expect(cfg.missing).toContain('PASS_TEAM_ID');
  });

  it('loads certificates and signs a pass', () => {
    expect(config.configured).toBe(true);
    expect(config.passTypeIdentifier).toBe('pass.test.cards');
    expect(config.teamIdentifier).toBe('ABCDE12345');

    const zip = buildSignedPass({ passJson: PASS_JSON, images: { 'icon.png': PNG_1X1 } }, config);
    const files = unzipSync(zip);
    expect(Object.keys(files).sort()).toEqual(['icon.png', 'manifest.json', 'pass.json', 'signature']);

    const passJson = JSON.parse(strFromU8(files['pass.json'])) as Record<string, unknown>;
    expect(passJson.formatVersion).toBe(1);
    expect(passJson.passTypeIdentifier).toBe('pass.test.cards');
    expect(passJson.teamIdentifier).toBe('ABCDE12345');
    expect(passJson.serialNumber).toBe('test-serial-1');

    const manifest = JSON.parse(strFromU8(files['manifest.json'])) as Record<string, string>;
    expect(Object.keys(manifest).sort()).toEqual(['icon.png', 'pass.json']);
    for (const name of Object.keys(manifest)) {
      expect(manifest[name]).toBe(createHash('sha1').update(files[name]).digest('hex'));
    }
  });

  it('creates a detached PKCS#7 signature matching the manifest', () => {
    const zip = buildSignedPass({ passJson: PASS_JSON, images: { 'icon.png': PNG_1X1 } }, config);
    const files = unzipSync(zip);
    const manifestBytes = Buffer.from(files['manifest.json']);
    const { asn1 } = forge;
    type AsnNode = { value: string | AsnNode[] };
    const kids = (node: AsnNode): AsnNode[] => node.value as AsnNode[];
    const prim = (node: AsnNode): string => node.value as string;
    const info = asn1.fromDer(
      forge.util.createBuffer(Buffer.from(files['signature']).toString('binary'))
    ) as unknown as AsnNode;
    expect(asn1.derToOid(prim(kids(info)[0]))).toBe('1.2.840.113549.1.7.2');
    const signedData = kids(kids(info)[1])[0];
    // В detached-подписи содержимое manifest.json не дублируется в EncapsulatedContentInfo.
    expect(kids(kids(signedData)[2]).length).toBe(1);
    const signerInfo = kids(kids(signedData)[4])[0];
    const signedAttrs = kids(signerInfo)[3];
    const digestAttr = kids(signedAttrs).find(
      (attr) => asn1.derToOid(prim(kids(attr)[0])) === '1.2.840.113549.1.9.4'
    );
    expect(digestAttr).toBeTruthy();
    const digestInSignature = Buffer.from(prim(kids(kids(digestAttr!)[1])[0]), 'binary').toString('hex');
    expect(digestInSignature).toBe(createHash('sha256').update(manifestBytes).digest('hex'));

    const attrsDer = Buffer.from(asn1.toDer(signedAttrs as unknown as forge.asn1.Asn1).getBytes(), 'binary');
    attrsDer[0] = 0x31; // SET OF вместо неявного тега [0]
    const signature = Buffer.from(prim(kids(signerInfo)[5]), 'binary');
    expect(verify('sha256', attrsDer, createPublicKey(certPublicKeyPem), signature)).toBe(true);
  });

  it('rejects invalid payloads with clear errors', () => {
    expect(() => validatePassPayload(null)).toThrow(PassSignError);
    expect(() => validatePassPayload({ passJson: PASS_JSON, images: {} })).toThrow('нужен icon.png');
    expect(() => validatePassPayload({ passJson: PASS_JSON, images: { 'x.exe': PNG_1X1 } })).toThrow('Недопустимое имя');
    expect(() => validatePassPayload({ passJson: { ...PASS_JSON, barcodes: [] }, images: { 'icon.png': PNG_1X1 } })).toThrow('штрих-кода');
    expect(() => validatePassPayload({ passJson: { ...PASS_JSON, description: '' }, images: { 'icon.png': PNG_1X1 } })).toThrow('описание');
    expect(() => validatePassPayload({ passJson: PASS_JSON, images: { 'icon.png': 'not base64!!' } })).toThrow('base64');
  });

  it('rejects wrong certificate password', () => {
    let error: unknown = null;
    try {
      loadSignerConfig({
        PASS_CERT: join(dir, 'cert.p12'),
        PASS_CERT_PASSWORD: 'wrong',
        WWDR_CERT: join(dir, 'wwdr.pem'),
        PASS_TYPE_ID: 'pass.test.cards',
        PASS_TEAM_ID: 'ABCDE12345'
      });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(PassSignError);
    expect((error as PassSignError).message).toContain('Не удалось открыть .p12');
  });
});
