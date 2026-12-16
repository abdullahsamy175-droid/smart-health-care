import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CryptoError } from '../../lib/crypto.js';
import {
  createNationalIdCrypto,
  InvalidNationalIdError,
  isValidNationalId,
  maskNationalId,
  normalizeNationalId,
  parseNationalId,
} from './nationalId.js';

// Synthetic IDs only (format-valid, not real people).
const MALE_1990_CAIRO = '29001010123456'; // 2|900101|01|2345|6 -> 13th digit 5 = male
const FEMALE_2005_GIZA = '30506152112349'; // 3|050615|21|1234|9 -> 13th digit 4 = female
const TODAY = new Date('2026-12-16T00:00:00Z');

const newCrypto = () => createNationalIdCrypto({ encryptionKey: randomBytes(32), hmacKey: randomBytes(32) });

describe('normalizeNationalId', () => {
  it('removes spaces and dashes', () => {
    expect(normalizeNationalId(' 2900101-0123 456 ')).toBe(MALE_1990_CAIRO);
  });

  it('converts Arabic-Indic digits', () => {
    expect(normalizeNationalId('٢٩٠٠١٠١٠١٢٣٤٥٦')).toBe(MALE_1990_CAIRO);
    expect(normalizeNationalId('۲۹۰۰۱۰۱۰۱۲۳۴۵۶')).toBe(MALE_1990_CAIRO);
  });
});

describe('parseNationalId', () => {
  it('decodes birth date, gender and governorate', () => {
    expect(parseNationalId(MALE_1990_CAIRO, TODAY)).toEqual({
      birthDate: '1990-01-01',
      gender: 'male',
      governorateCode: '01',
      governorate: 'Cairo',
    });
    expect(parseNationalId(FEMALE_2005_GIZA, TODAY)).toEqual({
      birthDate: '2005-06-15',
      gender: 'female',
      governorateCode: '21',
      governorate: 'Giza',
    });
  });

  it('accepts 29 February in a leap year', () => {
    expect(parseNationalId('30002290112345', TODAY).birthDate).toBe('2000-02-29');
  });

  it.each([
    ['too short', '2900101012345', /14 digits/],
    ['too long', '290010101234567', /14 digits/],
    ['letters', '2900101012345A', /14 digits/],
    ['bad century digit', '19001010123456', /first digit/],
    ['month 13', '29013010123456', /real date/],
    ['30 February', '29002300123456', /real date/],
    ['29 February in a non-leap year', '29902290123456', /real date/],
    ['born in the future', '32701010123456', /future/],
    ['unknown governorate 99', '29001019923456', /governorate/],
  ])('rejects %s', (_label, id, reason) => {
    expect(() => parseNationalId(id, TODAY)).toThrow(InvalidNationalIdError);
    expect(() => parseNationalId(id, TODAY)).toThrow(reason);
  });

  it('never puts the ID in the error message', () => {
    try {
      parseNationalId('29001019923456', TODAY);
      expect.unreachable();
    } catch (err) {
      expect(String(err)).not.toContain('29001019923456');
    }
  });
});

describe('isValidNationalId', () => {
  it('normalizes before validating', () => {
    expect(isValidNationalId('٢٩٠٠١٠١٠١٢٣٤٥٦', TODAY)).toBe(true);
    expect(isValidNationalId('not an id', TODAY)).toBe(false);
  });
});

describe('createNationalIdCrypto', () => {
  it('round-trips: decrypt(encrypt(id)) returns the normalized ID', () => {
    const c = newCrypto();
    expect(c.decrypt(c.encrypt(MALE_1990_CAIRO))).toBe(MALE_1990_CAIRO);
    expect(c.decrypt(c.encrypt('٢٩٠٠١٠١-٠١٢٣٤٥٦'))).toBe(MALE_1990_CAIRO);
  });

  it('fails to decrypt with a different (wrong) key', () => {
    const payload = newCrypto().encrypt(MALE_1990_CAIRO);
    expect(() => newCrypto().decrypt(payload)).toThrow(CryptoError);
  });

  it('fails to decrypt a tampered value', () => {
    const c = newCrypto();
    const parts = c.encrypt(MALE_1990_CAIRO).split('.');
    parts[3] = parts[3]!.startsWith('A') ? `B${parts[3]!.slice(1)}` : `A${parts[3]!.slice(1)}`;
    expect(() => c.decrypt(parts.join('.'))).toThrow(CryptoError);
  });

  it('refuses to encrypt an invalid ID', () => {
    expect(() => newCrypto().encrypt('12345')).toThrow(InvalidNationalIdError);
  });

  it('blind index is deterministic and the same for any formatting of the ID', () => {
    const c = newCrypto();
    const idx = c.blindIndex(MALE_1990_CAIRO);
    expect(idx).toMatch(/^[0-9a-f]{64}$/);
    expect(c.blindIndex(' 2900101-0123456 ')).toBe(idx);
    expect(c.blindIndex('٢٩٠٠١٠١٠١٢٣٤٥٦')).toBe(idx);
  });

  it('blind index differs between IDs and between HMAC keys', () => {
    const c1 = newCrypto();
    const c2 = newCrypto();
    expect(c1.blindIndex(MALE_1990_CAIRO)).not.toBe(c1.blindIndex(FEMALE_2005_GIZA));
    expect(c1.blindIndex(MALE_1990_CAIRO)).not.toBe(c2.blindIndex(MALE_1990_CAIRO));
  });

  it('blind index does not reveal the ID', () => {
    expect(newCrypto().blindIndex(MALE_1990_CAIRO)).not.toContain(MALE_1990_CAIRO);
  });

  it('protect() returns ciphertext and index that match encrypt/blindIndex', () => {
    const c = newCrypto();
    const { nationalIdEncrypted, nationalIdHash } = c.protect(FEMALE_2005_GIZA);
    expect(c.decrypt(nationalIdEncrypted)).toBe(FEMALE_2005_GIZA);
    expect(nationalIdHash).toBe(c.blindIndex(FEMALE_2005_GIZA));
  });

  it('refuses to start when the encryption and HMAC keys are the same', () => {
    const k = randomBytes(32);
    expect(() => createNationalIdCrypto({ encryptionKey: k, hmacKey: Buffer.from(k) })).toThrow(/different keys/);
  });

  it('refuses keys that are not 32 bytes', () => {
    expect(() => createNationalIdCrypto({ encryptionKey: randomBytes(16), hmacKey: randomBytes(32) })).toThrow(
      CryptoError,
    );
  });
});

describe('maskNationalId', () => {
  it('shows only the last 4 digits', () => {
    expect(maskNationalId(MALE_1990_CAIRO)).toBe('**********3456');
  });
});
