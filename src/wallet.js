import { getPublicKey, utils as secp256k1Utils } from "@noble/secp256k1";
import { ripemd160 } from "@noble/hashes/ripemd160";
import { sha256 } from "@noble/hashes/sha2";

export const BTCE_P2PKH_VERSION = 0x21;
export const BTCE_SECRET_KEY_VERSION = 0x80;
export const BTCE_BECH32_HRP = "btce";

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function bytesToHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function hexToBytes(hex) {
  if (!/^(?:[0-9a-fA-F]{2})+$/.test(hex)) {
    throw new Error("Invalid hexadecimal key");
  }
  return Uint8Array.from(hex.match(/.{2}/g).map((pair) => Number.parseInt(pair, 16)));
}

function doubleSha256(bytes) {
  return sha256(sha256(bytes));
}

function base58Encode(bytes) {
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros += 1;

  const digits = [0];
  for (let i = zeros; i < bytes.length; i += 1) {
    let carry = bytes[i];
    for (let j = 0; j < digits.length; j += 1) {
      carry += digits[j] << 8;
      digits[j] = carry % 58;
      carry = Math.floor(carry / 58);
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }

  let result = "1".repeat(zeros);
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    result += BASE58_ALPHABET[digits[i]];
  }
  return result;
}

export function base58CheckEncode(payload) {
  const checksum = doubleSha256(payload).slice(0, 4);
  const full = new Uint8Array(payload.length + checksum.length);
  full.set(payload);
  full.set(checksum, payload.length);
  return base58Encode(full);
}

function hash160(bytes) {
  return ripemd160(sha256(bytes));
}

export function randomPrivateKey() {
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error("Secure random number generation is unavailable");
  }

  for (;;) {
    const key = globalThis.crypto.getRandomValues(new Uint8Array(32));
    if (secp256k1Utils.isValidPrivateKey(key)) return key;
  }
}

export function privateKeyToWif(privateKey) {
  if (!secp256k1Utils.isValidPrivateKey(privateKey)) {
    throw new Error("Invalid private key");
  }

  const payload = new Uint8Array(34);
  payload[0] = BTCE_SECRET_KEY_VERSION;
  payload.set(privateKey, 1);
  payload[33] = 0x01;
  return base58CheckEncode(payload);
}

export function privateKeyToPublicKey(privateKey) {
  if (!secp256k1Utils.isValidPrivateKey(privateKey)) {
    throw new Error("Invalid private key");
  }
  return getPublicKey(privateKey, true);
}

export function publicKeyToP2pkh(publicKey) {
  const payload = new Uint8Array(21);
  payload[0] = BTCE_P2PKH_VERSION;
  payload.set(hash160(publicKey), 1);
  return base58CheckEncode(payload);
}

function bech32Polymod(values) {
  const generators = [
    0x3b6a57b2,
    0x26508e6d,
    0x1ea119fa,
    0x3d4233dd,
    0x2a1462b3,
  ];
  let checksum = 1;
  for (const value of values) {
    const top = checksum >>> 25;
    checksum = ((checksum & 0x1ffffff) << 5) ^ value;
    for (let i = 0; i < generators.length; i += 1) {
      if ((top >>> i) & 1) checksum ^= generators[i];
    }
  }
  return checksum >>> 0;
}

function bech32HrpExpand(hrp) {
  const result = [];
  for (const char of hrp) result.push(char.charCodeAt(0) >>> 5);
  result.push(0);
  for (const char of hrp) result.push(char.charCodeAt(0) & 31);
  return result;
}

function convertBits(data, fromBits, toBits, pad) {
  let acc = 0;
  let bits = 0;
  const result = [];
  const maxAcc = (1 << toBits) - 1;

  for (const value of data) {
    if (value < 0 || (value >>> fromBits) !== 0) throw new Error("Invalid Bech32 data");
    acc = (acc << fromBits) | value;
    bits += fromBits;
    while (bits >= toBits) {
      bits -= toBits;
      result.push((acc >>> bits) & maxAcc);
    }
  }

  if (pad) {
    if (bits > 0) result.push((acc << (toBits - bits)) & maxAcc);
  } else if (bits >= fromBits || ((acc << (toBits - bits)) & maxAcc) !== 0) {
    throw new Error("Invalid Bech32 padding");
  }
  return result;
}

export function bech32Encode(hrp, data) {
  const charset = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
  const values = [0, ...convertBits(data, 8, 5, true)];
  const polymod = bech32Polymod([...bech32HrpExpand(hrp), ...values, 0, 0, 0, 0, 0, 0]) ^ 1;
  const checksum = [];
  for (let i = 0; i < 6; i += 1) {
    checksum.push((polymod >>> (5 * (5 - i))) & 31);
  }
  return `${hrp}1${[...values, ...checksum].map((value) => charset[value]).join("")}`;
}

export function publicKeyToP2wpkh(publicKey) {
  const program = hash160(publicKey);
  const witness = new Uint8Array(21);
  witness[0] = 0;
  witness.set(program, 1);
  return bech32Encode(BTCE_BECH32_HRP, witness);
}
