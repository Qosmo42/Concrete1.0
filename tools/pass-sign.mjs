/**
 * Подпись Apple Wallet .pkpass без внешних сервисов.
 *
 * Нужны сертификаты Apple Developer:
 *   PASS_CERT          — путь к .p12 (сертификат Pass Type ID + закрытый ключ)
 *   PASS_CERT_PASSWORD — пароль от .p12
 *   WWDR_CERT          — путь к сертификату Apple WWDR (PEM или DER)
 *   PASS_TYPE_ID       — идентификатор Pass Type ID, например pass.ru.kartochki.cards
 *   PASS_TEAM_ID       — Team ID из Apple Developer (10 символов)
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import forge from 'node-forge';
import { strToU8, zipSync } from 'fflate';

const { pki, pkcs12, pkcs7, asn1, util, oids } = forge;

export const REQUIRED_ENV = ['PASS_CERT', 'PASS_CERT_PASSWORD', 'WWDR_CERT', 'PASS_TYPE_ID', 'PASS_TEAM_ID'];

export class PassSignError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.name = 'PassSignError';
    this.status = status;
  }
}

function toBinaryString(buffer) {
  return Buffer.from(buffer).toString('binary');
}

function binaryToBytes(binary) {
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function readBytes(path, envName) {
  try {
    return readFileSync(path);
  } catch (e) {
    const code = e && typeof e === 'object' && 'code' in e ? String(e.code) : '';
    if (code === 'ENOENT') {
      throw new PassSignError(`Файл из ${envName} не найден: ${path}`, 503);
    }
    throw new PassSignError(`Не удалось прочитать файл из ${envName}: ${path}`, 503);
  }
}

function loadCertificate(buffer, envName) {
  const binary = toBinaryString(buffer);
  try {
    if (binary.includes('-----BEGIN CERTIFICATE-----')) {
      return pki.certificateFromPem(binary);
    }
    return pki.certificateFromAsn1(asn1.fromDer(util.createBuffer(binary)));
  } catch {
    throw new PassSignError(`Не удалось разобрать сертификат из ${envName}. Ожидается PEM или DER.`, 503);
  }
}

function loadP12(buffer, password) {
  let p12;
  try {
    p12 = pkcs12.pkcs12FromAsn1(
      asn1.fromDer(util.createBuffer(toBinaryString(buffer))),
      password
    );
  } catch (e) {
    const reason = e instanceof Error && /password/i.test(e.message) ? ' Неверный пароль PASS_CERT_PASSWORD.' : '';
    throw new PassSignError(`Не удалось открыть .p12 из PASS_CERT.${reason}`, 503);
  }

  const certBags = p12.getBags({ bagType: oids.certBag })[oids.certBag] ?? [];
  const keyBags = [
    ...(p12.getBags({ bagType: oids.pkcs8ShroudedKeyBag })[oids.pkcs8ShroudedKeyBag] ?? []),
    ...(p12.getBags({ bagType: oids.keyBag })[oids.keyBag] ?? [])
  ];
  const certs = certBags.map((bag) => bag.cert).filter(Boolean);
  const key = keyBags[0]?.key;
  if (!key) {
    throw new PassSignError('В .p12 из PASS_CERT нет закрытого ключа.', 503);
  }
  if (!certs.length) {
    throw new PassSignError('В .p12 из PASS_CERT нет сертификата Pass Type ID.', 503);
  }
  const matching =
    certs.find((cert) => {
      const pub = cert.publicKey;
      return pub && key.n && key.e && pub.n && pub.e && pub.n.equals(key.n) && pub.e.equals(key.e);
    }) ?? certs[0];

  return { key, cert: matching };
}

/** Проверяет окружение и загружает сертификаты. Ничего не логирует и не раскрывает. */
export function loadSignerConfig(env = process.env) {
  const missing = REQUIRED_ENV.filter((name) => !String(env[name] ?? '').trim());
  if (missing.length) {
    return { configured: false, missing };
  }

  const { key, cert } = loadP12(readBytes(String(env.PASS_CERT), 'PASS_CERT'), String(env.PASS_CERT_PASSWORD));
  const wwdr = loadCertificate(readBytes(String(env.WWDR_CERT), 'WWDR_CERT'), 'WWDR_CERT');

  const now = Date.now();
  const expiresAt = cert.validity?.notAfter instanceof Date ? cert.validity.notAfter.getTime() : null;
  if (expiresAt !== null && expiresAt < now) {
    throw new PassSignError('Срок действия сертификата Pass Type ID истёк. Выпустите новый в Apple Developer.', 503);
  }

  let warning = null;
  try {
    if (!wwdr.verify(cert)) {
      warning = 'Сертификат Pass Type ID не подтверждается сертификатом WWDR. Проверьте, что WWDR_CERT от Apple и соответствует типу сертификата.';
    }
  } catch {
    warning = 'Не удалось проверить цепочку сертификатов. Убедитесь, что WWDR_CERT от Apple.';
  }

  return {
    configured: true,
    missing: [],
    passTypeIdentifier: String(env.PASS_TYPE_ID).trim(),
    teamIdentifier: String(env.PASS_TEAM_ID).trim(),
    key,
    cert,
    wwdr,
    expiresAt,
    warning
  };
}

const ALLOWED_IMAGE = /^[a-zA-Z0-9][a-zA-Z0-9@_-]*\.(png|jpg|jpeg)$/;
const MAX_IMAGES = 20;
const MAX_BASE64_LENGTH = 2_000_000;

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Проверяет тело запроса POST /api/pass: { passJson, images }. */
export function validatePassPayload(payload) {
  if (!isRecord(payload)) {
    throw new PassSignError('Ожидается JSON вида { passJson, images }.', 400);
  }
  if (!isRecord(payload.passJson)) {
    throw new PassSignError('В запросе нет passJson.', 400);
  }
  const passJson = payload.passJson;
  if (typeof passJson.description !== 'string' || !passJson.description.trim()) {
    throw new PassSignError('В pass.json не указано описание (description).', 400);
  }
  if (typeof passJson.organizationName !== 'string' || !passJson.organizationName.trim()) {
    throw new PassSignError('В pass.json не указано имя организации (organizationName).', 400);
  }
  if (typeof passJson.serialNumber !== 'string' || !passJson.serialNumber.trim()) {
    throw new PassSignError('В pass.json не указан серийный номер (serialNumber).', 400);
  }
  let barcodes = passJson.barcodes;
  if (!Array.isArray(barcodes) && isRecord(passJson.barcode)) barcodes = [passJson.barcode];
  if (!Array.isArray(barcodes) || !barcodes.length) {
    throw new PassSignError('В pass.json нет ни одного штрих-кода (barcodes).', 400);
  }
  for (const code of barcodes) {
    if (!isRecord(code) || typeof code.format !== 'string' || typeof code.message !== 'string' || !code.message) {
      throw new PassSignError('Некорректное описание штрих-кода в pass.json.', 400);
    }
    if (
      code.format !== 'PKBarcodeFormatQR' &&
      code.format !== 'PKBarcodeFormatCode128' &&
      code.format !== 'PKBarcodeFormatPDF417' &&
      code.format !== 'PKBarcodeFormatAztec'
    ) {
      throw new PassSignError('Неизвестный формат штрих-кода в pass.json.', 400);
    }
  }

  const rawImages = payload.images ?? {};
  if (!isRecord(rawImages)) {
    throw new PassSignError('Поле images должно быть объектом { имя файла: base64 }.', 400);
  }
  const imageEntries = Object.entries(rawImages);
  if (imageEntries.length > MAX_IMAGES) {
    throw new PassSignError('Слишком много изображений для одного пропуска.', 400);
  }
  const images = {};
  for (const [name, raw] of imageEntries) {
    if (!ALLOWED_IMAGE.test(name) || name.toLowerCase() === 'pass.json') {
      throw new PassSignError(`Недопустимое имя изображения: ${name}`, 400);
    }
    if (typeof raw !== 'string') {
      throw new PassSignError(`Изображение ${name} должно быть строкой base64.`, 400);
    }
    const base64 = raw.replace(/^data:image\/(?:png|jpe?g);base64,/, '').replace(/\s+/g, '');
    if (!base64 || base64.length > MAX_BASE64_LENGTH) {
      throw new PassSignError(`Некорректный размер изображения ${name}.`, 400);
    }
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
      throw new PassSignError(`Изображение ${name} не является корректным base64.`, 400);
    }
    const bytes = Buffer.from(base64, 'base64');
    if (!bytes.length) {
      throw new PassSignError(`Пустое изображение ${name}.`, 400);
    }
    const isPng = bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isJpg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (/\\.png$/i.test(name) && !isPng) {
      throw new PassSignError(`Файл ${name} не похож на PNG.`, 400);
    }
    if (/\\.jpe?g$/i.test(name) && !isJpg) {
      throw new PassSignError(`Файл ${name} не похож на JPEG.`, 400);
    }
    images[name] = new Uint8Array(bytes);
  }
  if (!images['icon.png']) {
    throw new PassSignError('Для пропуска нужен icon.png.', 400);
  }

  return { passJson, images };
}

function sha1Hex(bytes) {
  return createHash('sha1').update(bytes).digest('hex');
}

function signManifest(manifestBytes, config) {
  try {
    const p7 = pkcs7.createSignedData();
    p7.content = util.createBuffer(toBinaryString(manifestBytes));
    p7.addCertificate(config.cert);
    p7.addCertificate(config.wwdr);
    p7.addSigner({
      key: config.key,
      certificate: config.cert,
      digestAlgorithm: oids.sha256,
      authenticatedAttributes: [
        { type: oids.contentType, value: oids.data },
        { type: oids.messageDigest },
        { type: oids.signingTime, value: new Date() }
      ]
    });
    p7.sign({ detached: true });
    const der = asn1.toDer(p7.toAsn1()).getBytes();
    if (!der) throw new Error('пустая подпись');
    return binaryToBytes(der);
  } catch (e) {
    console.error('Ошибка подписи manifest.json:', e instanceof Error ? e.message : e);
    throw new PassSignError('Не удалось подписать manifest.json. Проверьте сертификаты и их срок действия.', 500);
  }
}

/**
 * Собирает подписанный .pkpass из уже проверенных данных.
 * Возвращает Uint8Array (zip).
 */
export function buildSignedPass(payload, config) {
  if (!config?.configured) {
    throw new PassSignError('Сервис подписи не настроен: не хватает сертификатов или переменных окружения.', 503);
  }
  const { passJson, images } = validatePassPayload(payload);

  const finalJson = {
    ...passJson,
    formatVersion: 1,
    passTypeIdentifier: config.passTypeIdentifier,
    teamIdentifier: config.teamIdentifier
  };

  const files = {
    ...images,
    'pass.json': strToU8(JSON.stringify(finalJson))
  };

  const manifest = {};
  for (const [name, bytes] of Object.entries(files)) manifest[name] = sha1Hex(bytes);

  const manifestBytes = strToU8(JSON.stringify(manifest));
  const signature = signManifest(manifestBytes, config);

  const archive = {
    ...files,
    'manifest.json': manifestBytes,
    signature
  };

  return zipSync(archive, { level: 6 });
}
