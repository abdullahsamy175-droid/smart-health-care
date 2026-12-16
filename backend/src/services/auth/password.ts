import bcrypt from 'bcryptjs';
import { env } from '../../config/env.js';

/** bcrypt only uses the first 72 bytes of a password, so longer ones are rejected rather than silently cut. */
const MAX_PASSWORD_BYTES = 72;
const MIN_PASSWORD_LENGTH = 10;

/** Returns a user-facing problem with the password, or null if it is acceptable. */
export function passwordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) return 'Password is too long (maximum 72 bytes).';
  if (!/\p{L}/u.test(password) || !/\p{N}/u.test(password)) return 'Password must contain at least one letter and one number.';
  return null;
}

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, env.BCRYPT_COST);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/**
 * A real bcrypt hash of a random value. Login compares against it when the email is unknown,
 * so "no such user" takes as long as "wrong password" and can't be detected by timing.
 */
const dummyHash = bcrypt.hashSync(`dummy-${Math.random()}`, env.BCRYPT_COST);
export async function burnPasswordCheck(password: string): Promise<void> {
  await bcrypt.compare(password, dummyHash);
}
