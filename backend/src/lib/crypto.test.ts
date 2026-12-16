import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  CryptoError,
  decodeKey,
  decryptString,
  encryptString,
  hmacSha256Hex,
  randomToken,
  sha256Hex,
  timingSafeEqualHex,
} from './crypto.js';

const key = () => randomBytes(32);
const AAD = 'test.field';

/** Flips one character of a base64url string to simulate tampering. */
function flip(s: string): string {
  const c = s[0] === 'A' ? 'B' : 'A';
  return c + s.slice(1);
}

describe('encryptString / decryptString (AES-256-GCM)', () => {
  it('round-trips a value', () => {
    const k = key();
    expect(decryptString(encryptString('hello ✓ مرحبا', k, AAD), k, AAD)).toBe('hello ✓ مرحبا');
  });

  it('produces the v1.<iv>.<tag>.<data> format', () => {
    expect(encryptString('x', key(), AAD)).toMatch(/^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
  });

  it('gives different ciphertext each time for the same input (random IV)', () => {
    const k = key();
    expect(encryptString('same', k, AAD)).not.toBe(encryptString('same', k, AAD));
  });

  it('does not contain the plaintext', () => {
    const payload = encryptString('29001010123456', key(), AAD);
    expect(payload).not.toContain('29001010123456');
  });

  it('fails with the wrong key', () => {
    const payload = encryptString('secret', key(), AAD);
    expect(() => decryptString(payload, key(), AAD)).toThrow(CryptoError);
  });

  it('fails with a different AAD (ciphertext bound to its field)', () => {
    const k = key();
    const payload = encryptString('secret', k, AAD);
    expect(() => decryptString(payload, k, 'other.field')).toThrow(CryptoError);
  });

  it.each([
    ['ciphertext', 3],
    ['auth tag', 2],
    ['iv', 1],
  ])('fails when the %s is tampered with', (_label, index) => {
    const k = key();
    const parts = encryptString('secret value', k, AAD).split('.');
    parts[index] = flip(parts[index]!);
    expect(() => decryptString(parts.join('.'), k, AAD)).toThrow(CryptoError);
  });

  it.each(['', 'garbage', 'v2.a.b.c', 'v1.a.b', 'v1.AAAA.AAAA.AAAA'])('rejects malformed payload %j', (bad) => {
    expect(() => decryptString(bad, key(), AAD)).toThrow(CryptoError);
  });

  it('rejects keys that are not 32 bytes', () => {
    expect(() => encryptString('x', randomBytes(16), AAD)).toThrow(CryptoError);
    expect(() => decryptString('v1.a.b.c', randomBytes(31), AAD)).toThrow(CryptoError);
  });

  it('never puts the plaintext in error messages', () => {
    const payload = encryptString('29001010123456', key(), AAD);
    try {
      decryptString(payload, key(), AAD);
      expect.unreachable();
    } catch (err) {
      expect(String(err)).not.toContain('29001010123456');
    }
  });
});

describe('decodeKey', () => {
  it('accepts base64 of exactly 32 bytes', () => {
    const k = randomBytes(32);
    expect(decodeKey(k.toString('base64')).equals(k)).toBe(true);
  });

  it('rejects other lengths', () => {
    expect(() => decodeKey(randomBytes(24).toString('base64'), 'NID_ENC_KEY')).toThrow(/NID_ENC_KEY/);
  });
});

describe('hashing helpers', () => {
  it('hmacSha256Hex is deterministic per key and differs between keys', () => {
    const k1 = key();
    const k2 = key();
    expect(hmacSha256Hex(k1, 'a')).toBe(hmacSha256Hex(k1, 'a'));
    expect(hmacSha256Hex(k1, 'a')).toMatch(/^[0-9a-f]{64}$/);
    expect(hmacSha256Hex(k1, 'a')).not.toBe(hmacSha256Hex(k2, 'a'));
    expect(hmacSha256Hex(k1, 'a')).not.toBe(hmacSha256Hex(k1, 'b'));
  });

  it('sha256Hex matches a known vector', () => {
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('randomToken is URL-safe and unique', () => {
    const a = randomToken();
    expect(a).toMatch(/^[\w-]{43}$/);
    expect(randomToken()).not.toBe(a);
  });

  it('timingSafeEqualHex compares correctly', () => {
    const h = sha256Hex('x');
    expect(timingSafeEqualHex(h, h)).toBe(true);
    expect(timingSafeEqualHex(h, sha256Hex('y'))).toBe(false);
    expect(timingSafeEqualHex(h, h.slice(0, 32))).toBe(false);
    expect(timingSafeEqualHex('', '')).toBe(false);
  });
});
