import test from "node:test";
import assert from "node:assert/strict";
import {
  BTCE_P2PKH_VERSION,
  BTCE_SECRET_KEY_VERSION,
  base58CheckEncode,
  bytesToHex,
  hexToBytes,
  privateKeyToPublicKey,
  privateKeyToWif,
  publicKeyToP2pkh,
  publicKeyToP2wpkh,
} from "../src/wallet.js";

test("base58check encodes zero correctly", () => {
  assert.equal(base58CheckEncode(Uint8Array.of(0)), "1Wh4bh");
});

test("private key 1 produces a BTCE mainnet keypair", () => {
  const privateKey = hexToBytes("".padStart(62, "0") + "01");
  const publicKey = privateKeyToPublicKey(privateKey);
  const wif = privateKeyToWif(privateKey);
  const p2pkh = publicKeyToP2pkh(publicKey);
  const p2wpkh = publicKeyToP2wpkh(publicKey);

  assert.equal(privateKey.length, 32);
  assert.equal(publicKey.length, 33);
  assert.match(wif, /^[LK5].+/);
  assert.equal(p2pkh.length > 25, true);
  assert.match(p2wpkh, /^btce1/);
  assert.equal(BTCE_P2PKH_VERSION, 0x21);
  assert.equal(BTCE_SECRET_KEY_VERSION, 0x80);
  assert.equal(bytesToHex(privateKey).slice(-2), "01");
});
