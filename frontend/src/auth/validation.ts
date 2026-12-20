/*
 * Checks done before a form is sent, so people get answers at once. They mirror the server's
 * rules (backend/src/services/auth/password.ts, crypto/nationalId.ts), which still decide.
 * Each returns an i18n key under auth.errors, or undefined when the value is fine.
 */

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** Arabic-Indic digits to 0-9; spaces and dashes removed (people type IDs and codes both ways). */
export function normalizeDigits(input: string): string {
  let out = '';
  for (const ch of input) {
    const a = ARABIC_DIGITS.indexOf(ch);
    const p = PERSIAN_DIGITS.indexOf(ch);
    if (a >= 0) out += String(a);
    else if (p >= 0) out += String(p);
    else if (!/[\s-]/.test(ch)) out += ch;
  }
  return out;
}

const GOVERNORATE_CODES = new Set(['01', '02', '03', '04', '11', '12', '13', '14', '15', '16', '17', '18', '19', '21', '22', '23', '24', '25', '26', '27', '28', '29', '31', '32', '33', '34', '35', '88']);

export type NationalIdProblem = 'nationalIdMissing' | 'nationalIdLength' | 'nationalIdInvalid';

export function nationalIdProblem(raw: string, today = new Date()): NationalIdProblem | undefined {
  const id = normalizeDigits(raw);
  if (!id) return 'nationalIdMissing';
  if (!/^\d{14}$/.test(id)) return 'nationalIdLength';
  const century = id[0] === '2' ? 1900 : id[0] === '3' ? 2000 : 0;
  const year = century + Number(id.slice(1, 3));
  const month = Number(id.slice(3, 5));
  const day = Number(id.slice(5, 7));
  const birth = new Date(Date.UTC(year, month - 1, day));
  const realDate = century > 0 && birth.getUTCMonth() === month - 1 && birth.getUTCDate() === day;
  if (!realDate || birth > today || !GOVERNORATE_CODES.has(id.slice(7, 9))) return 'nationalIdInvalid';
  return undefined;
}

/** Birth date (YYYY-MM-DD) and sex as the National ID records them; call only on a valid ID. */
export function nationalIdInfo(raw: string): { birthDate: string; gender: 'male' | 'female' } {
  const id = normalizeDigits(raw);
  const year = (id[0] === '2' ? 1900 : 2000) + Number(id.slice(1, 3));
  return { birthDate: `${year}-${id.slice(3, 5)}-${id.slice(5, 7)}`, gender: Number(id[12]) % 2 === 1 ? 'male' : 'female' };
}

export function emailProblem(raw: string): 'emailMissing' | 'emailInvalid' | undefined {
  const email = raw.trim();
  if (!email) return 'emailMissing';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? undefined : 'emailInvalid';
}

export const MIN_PASSWORD_LENGTH = 10;

export function newPasswordProblem(password: string): 'passwordMissing' | 'passwordShort' | 'passwordLong' | 'passwordMix' | undefined {
  if (!password) return 'passwordMissing';
  if (password.length < MIN_PASSWORD_LENGTH) return 'passwordShort';
  if (new TextEncoder().encode(password).length > 72) return 'passwordLong';
  if (!/\p{L}/u.test(password) || !/\p{N}/u.test(password)) return 'passwordMix';
  return undefined;
}

export function codeProblem(raw: string): 'codeMissing' | 'codeFormat' | undefined {
  const code = normalizeDigits(raw);
  if (!code) return 'codeMissing';
  return /^\d{6}$/.test(code) ? undefined : 'codeFormat';
}

/** A phone number as the API stores it: digits with an optional leading +. */
export function normalizePhone(raw: string): string {
  return normalizeDigits(raw).replace(/[()]/g, '');
}

export function phoneProblem(raw: string): 'phoneInvalid' | undefined {
  const value = normalizePhone(raw);
  return !value || /^\+?\d{8,15}$/.test(value) ? undefined : 'phoneInvalid';
}
