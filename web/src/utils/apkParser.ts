export interface ParsedApkManifest {
  packageName: string;
  versionCode: number;
  versionName: string;
}

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;
const ZIP64_EOCD_LOCATOR_SIG = 0x07064b50;
const ZIP64_EOCD_SIG = 0x06064b50;

const RES_STRING_POOL_TYPE = 0x0001;
const RES_XML_TYPE = 0x0003;
const RES_XML_RESOURCE_MAP_TYPE = 0x0180;
const RES_XML_START_ELEMENT_TYPE = 0x0102;
const STRING_POOL_UTF8_FLAG = 1 << 8;

const ATTR_RES_VERSION_CODE = 0x0101021b;
const ATTR_RES_VERSION_NAME = 0x0101021c;
const ATTR_RES_VERSION_CODE_MAJOR = 0x01010576;

const TYPED_VALUE_STRING = 0x03;
const TYPED_VALUE_INT_DEC = 0x10;
const TYPED_VALUE_INT_HEX = 0x11;

const utf8Decoder = new TextDecoder("utf-8");
const utf16Decoder = new TextDecoder("utf-16le");

async function readSlice(file: File, start: number, end: number): Promise<Uint8Array> {
  const buf = await file.slice(start, end).arrayBuffer();
  return new Uint8Array(buf);
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("当前浏览器不支持本地解压 APK，将在上传时由服务端校验");
  }
  const stream = new DecompressionStream("deflate-raw");
  const writer = stream.writable.getWriter();
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  void writer.write(copy).then(() => writer.close());
  const buf = await new Response(stream.readable).arrayBuffer();
  return new Uint8Array(buf);
}

async function extractAndroidManifest(file: File): Promise<Uint8Array> {
  const tailSize = Math.min(file.size, 65557);
  const tailOffset = file.size - tailSize;
  const tail = await readSlice(file, tailOffset, file.size);
  const tailView = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);

  let eocdPos = -1;
  for (let i = tail.byteLength - 22; i >= 0; i -= 1) {
    if (tailView.getUint32(i, true) === EOCD_SIG) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) {
    throw new Error("无效的 APK 文件（未找到 ZIP 目录）");
  }

  let cdSize = tailView.getUint32(eocdPos + 12, true);
  let cdOffset = tailView.getUint32(eocdPos + 16, true);

  if (cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    const locatorPos = eocdPos - 20;
    if (
      locatorPos >= 0 &&
      tailView.getUint32(locatorPos, true) === ZIP64_EOCD_LOCATOR_SIG
    ) {
      const z64Offset = Number(tailView.getBigUint64(locatorPos + 8, true));
      const z64 = await readSlice(file, z64Offset, z64Offset + 56);
      const z64View = new DataView(z64.buffer, z64.byteOffset, z64.byteLength);
      if (z64View.getUint32(0, true) === ZIP64_EOCD_SIG) {
        cdSize = Number(z64View.getBigUint64(40, true));
        cdOffset = Number(z64View.getBigUint64(48, true));
      }
    }
  }

  const cd = await readSlice(file, cdOffset, cdOffset + cdSize);
  const cdView = new DataView(cd.buffer, cd.byteOffset, cd.byteLength);

  let pos = 0;
  while (pos + 46 <= cd.byteLength) {
    if (cdView.getUint32(pos, true) !== CD_SIG) break;
    const method = cdView.getUint16(pos + 10, true);
    const compSize = cdView.getUint32(pos + 20, true);
    const nameLen = cdView.getUint16(pos + 28, true);
    const extraLen = cdView.getUint16(pos + 30, true);
    const commentLen = cdView.getUint16(pos + 32, true);
    const localHeaderOffset = cdView.getUint32(pos + 42, true);
    const name = utf8Decoder.decode(cd.subarray(pos + 46, pos + 46 + nameLen));

    if (name === "AndroidManifest.xml") {
      const lfh = await readSlice(file, localHeaderOffset, localHeaderOffset + 30);
      const lfhView = new DataView(lfh.buffer, lfh.byteOffset, lfh.byteLength);
      if (lfhView.getUint32(0, true) !== LFH_SIG) {
        throw new Error("APK 本地文件头损坏");
      }
      const lfhNameLen = lfhView.getUint16(26, true);
      const lfhExtraLen = lfhView.getUint16(28, true);
      const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
      const compressed = await readSlice(file, dataStart, dataStart + compSize);
      if (method === 0) return compressed;
      if (method === 8) return inflateRaw(compressed);
      throw new Error(`不支持的 APK 压缩方式 (${method})`);
    }
    pos += 46 + nameLen + extraLen + commentLen;
  }

  throw new Error("APK 中缺少 AndroidManifest.xml");
}

function readUtf8Len(bytes: Uint8Array, pos: number): [number, number] {
  const first = bytes[pos];
  if ((first & 0x80) === 0) return [first, pos + 1];
  return [((first & 0x7f) << 8) | bytes[pos + 1], pos + 2];
}

function parseStringPool(chunk: Uint8Array, headerSize: number): string[] {
  const view = new DataView(chunk.buffer, chunk.byteOffset, chunk.byteLength);
  const stringCount = view.getUint32(8, true);
  const flags = view.getUint32(16, true);
  const stringsStart = view.getUint32(20, true);
  const isUtf8 = (flags & STRING_POOL_UTF8_FLAG) !== 0;

  const result: string[] = [];
  for (let i = 0; i < stringCount; i += 1) {
    const rel = view.getUint32(headerSize + i * 4, true);
    const pos = stringsStart + rel;
    if (isUtf8) {
      const [, next] = readUtf8Len(chunk, pos);
      const [byteLen, start] = readUtf8Len(chunk, next);
      result.push(utf8Decoder.decode(chunk.subarray(start, start + byteLen)));
    } else {
      const first = view.getUint16(pos, true);
      let charLen = first;
      let start = pos + 2;
      if ((first & 0x8000) !== 0) {
        const low = view.getUint16(pos + 2, true);
        charLen = ((first & 0x7fff) << 16) | low;
        start = pos + 4;
      }
      result.push(utf16Decoder.decode(chunk.subarray(start, start + charLen * 2)));
    }
  }
  return result;
}

function parseAxml(data: Uint8Array): ParsedApkManifest {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data.byteLength < 8 || view.getUint16(0, true) !== RES_XML_TYPE) {
    throw new Error("AndroidManifest.xml 不是有效的 AXML 格式");
  }
  const rootHeaderSize = view.getUint16(2, true);

  let pool: string[] = [];
  let resIds: number[] = [];

  let offset = rootHeaderSize;
  while (offset + 8 <= data.byteLength) {
    const chunkType = view.getUint16(offset, true);
    const headerSize = view.getUint16(offset + 2, true);
    const chunkSize = view.getUint32(offset + 4, true);
    if (
      headerSize < 8 ||
      chunkSize < headerSize ||
      offset + chunkSize > data.byteLength
    ) {
      throw new Error("AXML 结构损坏");
    }

    const chunk = data.subarray(offset, offset + chunkSize);
    const chunkView = new DataView(chunk.buffer, chunk.byteOffset, chunk.byteLength);

    if (chunkType === RES_STRING_POOL_TYPE) {
      pool = parseStringPool(chunk, headerSize);
    } else if (chunkType === RES_XML_RESOURCE_MAP_TYPE) {
      const count = Math.floor((chunkSize - headerSize) / 4);
      resIds = [];
      for (let i = 0; i < count; i += 1) {
        resIds.push(chunkView.getUint32(headerSize + i * 4, true));
      }
    } else if (chunkType === RES_XML_START_ELEMENT_TYPE) {
      const nameIdx = chunkView.getInt32(headerSize + 4, true);
      if (pool[nameIdx] === "manifest") {
        const attrStart = chunkView.getUint16(headerSize + 8, true);
        const attrSize = chunkView.getUint16(headerSize + 10, true);
        const attrCount = chunkView.getUint16(headerSize + 12, true);

        let packageName = "";
        let versionName = "";
        let versionCodeLow = 0;
        let versionCodeMajor = 0;
        let hasVersionCode = false;

        const base = headerSize + attrStart;
        for (let i = 0; i < attrCount; i += 1) {
          const p = base + i * attrSize;
          const attrNameIdx = chunkView.getInt32(p + 4, true);
          const rawValIdx = chunkView.getInt32(p + 8, true);
          const dataType = chunk[p + 15];
          const dataVal = chunkView.getUint32(p + 16, true);
          const attrName = pool[attrNameIdx] ?? "";
          const resId = resIds[attrNameIdx] ?? 0;

          const readStr = () => {
            if (rawValIdx >= 0 && rawValIdx < pool.length) return pool[rawValIdx];
            if (dataType === TYPED_VALUE_STRING && dataVal < pool.length) {
              return pool[dataVal];
            }
            return "";
          };

          if (attrName === "package") {
            packageName = readStr();
          } else if (resId === ATTR_RES_VERSION_CODE || attrName === "versionCode") {
            if (dataType === TYPED_VALUE_INT_DEC || dataType === TYPED_VALUE_INT_HEX) {
              versionCodeLow = dataVal;
              hasVersionCode = true;
            }
          } else if (
            resId === ATTR_RES_VERSION_CODE_MAJOR ||
            attrName === "versionCodeMajor"
          ) {
            if (dataType === TYPED_VALUE_INT_DEC || dataType === TYPED_VALUE_INT_HEX) {
              versionCodeMajor = dataVal;
            }
          } else if (resId === ATTR_RES_VERSION_NAME || attrName === "versionName") {
            versionName = readStr();
          }
        }

        const versionCode = hasVersionCode
          ? versionCodeMajor !== 0
            ? versionCodeMajor * 2 ** 32 + versionCodeLow
            : versionCodeLow | 0
          : 0;

        if (!packageName || versionCode <= 0 || !versionName) {
          throw new Error("AndroidManifest.xml 缺少包名或版本信息");
        }
        return { packageName, versionCode, versionName };
      }
    }
    offset += chunkSize;
  }

  throw new Error("AndroidManifest.xml 未找到 manifest 节点");
}

// 解析本地 APK 的 AndroidManifest.xml（AXML），返回包名与版本信息
export async function parseApkFile(file: File): Promise<ParsedApkManifest> {
  const manifestBytes = await extractAndroidManifest(file);
  return parseAxml(manifestBytes);
}
