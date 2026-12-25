import { createDecipheriv } from "node:crypto";

/** AES-128-ECB decrypt with PKCS7 unpadding. */
export function aesEcbDecrypt(data, key) {
  const decipher = createDecipheriv("aes-128-ecb", key, null);
  return Buffer.concat([decipher.update(data), decipher.final()]);
}

/** XOR every byte of data with a single-byte key. */
export function xorByte(data, byte) {
  const out = Buffer.allocUnsafe(data.length);
  for (let i = 0; i < data.length; i++) out[i] = data[i] ^ byte;
  return out;
}

/** Initialize the 256-byte box with NCM's RC4-style KSA. */
export function buildRc4Box(key) {
  const box = new Uint8Array(256);
  for (let i = 0; i < 256; i++) box[i] = i;
  let lastByte = 0;
  let keyOffset = 0;
  for (let i = 0; i < 256; i++) {
    const swap = box[i];
    const c = (swap + lastByte + key[keyOffset]) & 0xff;
    keyOffset = (keyOffset + 1) % key.length;
    box[i] = box[c];
    box[c] = swap;
    lastByte = c;
  }
  return box;
}

/** Build the 256-byte repeating NCM keystream. */
export function buildKeystream(box) {
  const mask = Buffer.allocUnsafe(256);
  for (let i = 0; i < 256; i++) {
    const index = (i + 1) % 256;
    const a = box[index];
    mask[i] = box[(a + box[(a + index) % 256]) % 256];
  }
  return mask;
}

/** XOR data with the repeating 256-byte keystream. */
export function xorKeystream(data, mask) {
  const out = Buffer.allocUnsafe(data.length);
  for (let i = 0; i < data.length; i++) out[i] = data[i] ^ mask[i & 0xff];
  return out;
}
