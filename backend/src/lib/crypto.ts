/**
 * Low-level crypto helpers on top of node:crypto. No environment access here, so this
 * module is easy to unit-test with throwaway keys.
 *
 * Encrypted payload format (all parts base64url):  v1.<iv>.<authTag>.<ciphertext>
 * The version prefix lets us rotate keys or algorithms later without guessing.
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32;
const IV_BYTES = 12; // 96-bit nonce, the GCM standard
const TAG_BYTES = 16;
const FORMAT_VERSION = 'v1';

export class CryptoError extends Error {
  override name = 'CryptoError';
}

/** Decodes a base64 key and checks it is exactly 32 bytes. */
export function decodeKey(base64: string, label = 'key'): Buffer {
  const key = Buffer.from(base64, 'base64');
  if (key.length !== KEY_BYTES) {
    throw new CryptoError(`${label} must decode to exactly ${KEY_BYTES} bytes`);
  }
  return key;
}

function assertKey(key: Buffer, label: string): void {
  if (!Buffer.isBuffer(key) || key.length !== KEY_BYTES) {
    throw new CryptoError(`${label} must be a ${KEY_BYTES}-byte Buffer`);
  }
}

/**
 * AES-256-GCM encrypt. A fresh random IV is used every time, so encrypting the same value
 * twice gives different output. `aad` (additional authenticated data) binds the ciphertext
 * to its purpose, e.g. "patients.national_id": it is not secret, but decrypting with a
 * different aad fails.
 */
export function encryptString(plaintext: string, key: Buffer, aad: string): string {
  assertKey(key, 'Encryption key');
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [FORMAT_VERSION, iv.toString('base64url'), tag.toString('base64url'), ciphertext.toString('base64url')].join('.');
}

/**
 * AES-256-GCM decrypt. Throws CryptoError (with a generic message that never contains the
 * data) if the key or aad is wrong, or if any part of the payload was altered.
 */
export function decryptString(payload: string, key: Buffer, aad: string): string {
  assertKey(key, 'Encryption key');
  const parts = payload.split('.');
  if (parts.length !== 4 || parts[0] !== FORMAT_VERSION) {
    throw new CryptoError('Unsupported or malformed encrypted payload');
  }
  const [, ivPart, tagPart, dataPart] = parts as [string, string, string, string];
  const iv = Buffer.from(ivPart, 'base64url');
  const tag = Buffer.from(tagPart, 'base64url');
  const data = Buffer.from(dataPart, 'base64url');
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
    throw new CryptoError('Unsupported or malformed encrypted payload');
  }
  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    throw new CryptoError('Decryption failed: wrong key or tampered data');
  }
}

/** HMAC-SHA256 as lowercase hex (64 chars). Deterministic for the same key and input. */
export function hmacSha256Hex(key: Buffer, data: string): string {
  assertKey(key, 'HMAC key');
  return createHmac('sha256', key).update(data, 'utf8').digest('hex');
}

/** SHA-256 as lowercase hex. Fine for hashing high-entropy random tokens (refresh, QR, OTP lookups). */
export function sha256Hex(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

/** Cryptographically random URL-safe token (default 32 bytes = 256 bits). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** Constant-time comparison of two hex strings (false if lengths differ). */
export function timingSafeEqualHex(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ab.length === bb.length && ab.length > 0 && timingSafeEqual(ab, bb);
}
