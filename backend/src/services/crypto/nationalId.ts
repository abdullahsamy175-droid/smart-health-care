/**
 * Egyptian National ID: validation, encryption at rest and the blind index.
 *
 * Format (14 digits):  C YYMMDD GG SSS X K
 *   C      century: 2 = 1900s, 3 = 2000s
 *   YYMMDD date of birth
 *   GG     governorate of birth registration (88 = born abroad)
 *   SSS X  sequence; X (13th digit) is odd for male, even for female
 *   K      check digit (algorithm not public, so not verified here)
 *
 * Storage: the plain ID is never written to the database.
 *   - patients.national_id_encrypted = AES-256-GCM(NID_ENC_KEY, id)      -> can be shown to authorised users
 *   - patients.national_id_hash      = HMAC-SHA256(NID_HMAC_KEY, id)     -> exact-match lookup + uniqueness
 * Error messages never include the ID.
 */
import { CryptoError, decryptString, encryptString, hmacSha256Hex } from '../../lib/crypto.js';

export class InvalidNationalIdError extends Error {
  override name = 'InvalidNationalIdError';
  constructor(public readonly reason: string) {
    super(`Invalid National ID: ${reason}`);
  }
}

/** Governorate codes used in Egyptian National IDs. */
export const GOVERNORATES: Readonly<Record<string, string>> = {
  '01': 'Cairo',
  '02': 'Alexandria',
  '03': 'Port Said',
  '04': 'Suez',
  '11': 'Damietta',
  '12': 'Dakahlia',
  '13': 'Sharqia',
  '14': 'Qalyubia',
  '15': 'Kafr El Sheikh',
  '16': 'Gharbia',
  '17': 'Monufia',
  '18': 'Beheira',
  '19': 'Ismailia',
  '21': 'Giza',
  '22': 'Beni Suef',
  '23': 'Fayoum',
  '24': 'Minya',
  '25': 'Assiut',
  '26': 'Sohag',
  '27': 'Qena',
  '28': 'Aswan',
  '29': 'Luxor',
  '31': 'Red Sea',
  '32': 'New Valley',
  '33': 'Matrouh',
  '34': 'North Sinai',
  '35': 'South Sinai',
  '88': 'Born abroad',
};

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const EASTERN_ARABIC_INDIC = '۰۱۲۳۴۵۶۷۸۹';

/** Converts Arabic-Indic digits to 0-9 and removes spaces and dashes. Does not validate. */
export function normalizeNationalId(input: string): string {
  let out = '';
  for (const ch of input.trim()) {
    const a = ARABIC_INDIC.indexOf(ch);
    const e = EASTERN_ARABIC_INDIC.indexOf(ch);
    if (a >= 0) out += String(a);
    else if (e >= 0) out += String(e);
    else if (ch === ' ' || ch === '-' || ch === ' ') continue;
    else out += ch;
  }
  return out;
}

export interface NationalIdInfo {
  /** ISO date, YYYY-MM-DD */
  birthDate: string;
  gender: 'male' | 'female';
  governorateCode: string;
  governorate: string;
}

/**
 * Validates a normalized ID and returns what it encodes. Throws InvalidNationalIdError.
 * `today` is injectable so tests are deterministic.
 */
export function parseNationalId(id: string, today: Date = new Date()): NationalIdInfo {
  if (!/^\d{14}$/.test(id)) throw new InvalidNationalIdError('must be exactly 14 digits');

  const century = id[0] === '2' ? 1900 : id[0] === '3' ? 2000 : null;
  if (century === null) throw new InvalidNationalIdError('first digit must be 2 or 3');

  const year = century + Number(id.slice(1, 3));
  const month = Number(id.slice(3, 5));
  const day = Number(id.slice(5, 7));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    month < 1 ||
    month > 12 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new InvalidNationalIdError('birth date is not a real date');
  }
  if (date.getTime() > today.getTime()) throw new InvalidNationalIdError('birth date is in the future');

  const governorateCode = id.slice(7, 9);
  const governorate = GOVERNORATES[governorateCode];
  if (!governorate) throw new InvalidNationalIdError('unknown governorate code');

  const genderDigit = Number(id[12]);
  return {
    birthDate: date.toISOString().slice(0, 10),
    gender: genderDigit % 2 === 1 ? 'male' : 'female',
    governorateCode,
    governorate,
  };
}

export function isValidNationalId(input: string, today?: Date): boolean {
  try {
    parseNationalId(normalizeNationalId(input), today);
    return true;
  } catch {
    return false;
  }
}

/** Binds ciphertexts to this column so they can't be swapped into another encrypted field. */
const AAD = 'patients.national_id';
/** Domain separation for the blind index; bump the version if the scheme ever changes. */
const BLIND_INDEX_PREFIX = 'nid-blind-index:v1:';

export interface NationalIdCrypto {
  /** Normalizes, validates, then encrypts. Throws InvalidNationalIdError. */
  encrypt(input: string): string;
  /** Throws CryptoError if the key is wrong or the stored value was altered. */
  decrypt(payload: string): string;
  /** Lookup hash for `patients.national_id_hash`. Normalizes and validates first. */
  blindIndex(input: string): string;
  /** Both values for an insert, from one validation. */
  protect(input: string): { nationalIdEncrypted: string; nationalIdHash: string };
}

export function createNationalIdCrypto(keys: { encryptionKey: Buffer; hmacKey: Buffer }): NationalIdCrypto {
  const { encryptionKey, hmacKey } = keys;
  if (encryptionKey.length !== 32 || hmacKey.length !== 32) {
    throw new CryptoError('National ID keys must each be 32 bytes');
  }
  if (encryptionKey.equals(hmacKey)) {
    // Reusing one key for two purposes weakens both; refuse to start.
    throw new CryptoError('NID_ENC_KEY and NID_HMAC_KEY must be different keys');
  }

  const validated = (input: string): string => {
    const id = normalizeNationalId(input);
    parseNationalId(id);
    return id;
  };
  const indexOf = (id: string) => hmacSha256Hex(hmacKey, BLIND_INDEX_PREFIX + id);

  return {
    encrypt: (input) => encryptString(validated(input), encryptionKey, AAD),
    decrypt: (payload) => decryptString(payload, encryptionKey, AAD),
    blindIndex: (input) => indexOf(validated(input)),
    protect: (input) => {
      const id = validated(input);
      return { nationalIdEncrypted: encryptString(id, encryptionKey, AAD), nationalIdHash: indexOf(id) };
    },
  };
}

/** Shows only the last 4 digits, for UI and logs: "**********3456". */
export function maskNationalId(id: string): string {
  const n = normalizeNationalId(id);
  return n.length <= 4 ? '****' : '*'.repeat(n.length - 4) + n.slice(-4);
}
