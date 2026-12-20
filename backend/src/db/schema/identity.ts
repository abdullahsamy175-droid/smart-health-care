import { sql } from 'drizzle-orm';
import { check, index, inet, integer, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, serverNow, timestamps, tstz } from './_shared.js';
import { accountStatus, otpPurpose, userRole } from './enums.js';

/** Every account: patients, doctors, hospital staff, pharmacists, admins. */
export const users = pgTable(
  'users',
  {
    id: uuid().primaryKey().defaultRandom(),
    email: text().notNull(),
    phone: text(),
    passwordHash: text().notNull(),
    fullName: text().notNull(),
    role: userRole().notNull(),
    status: accountStatus().notNull().default('pending_verification'),
    emailVerifiedAt: tstz(),
    phoneVerifiedAt: tstz(),
    failedLoginCount: integer().notNull().default(0),
    lockedUntil: tstz(),
    lastLoginAt: tstz(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('users_email_lower_uq').on(sql`lower(${t.email})`),
    uniqueIndex('users_phone_uq').on(t.phone),
    index('users_role_idx').on(t.role),
    check('users_failed_login_count_nonneg', sql`${t.failedLoginCount} >= 0`),
  ],
);

/**
 * Refresh-token sessions. Tokens rotate on every refresh: the old row is revoked and
 * `replacedBy` points at the new one. Reuse of a revoked token revokes the whole family.
 * The 30-minute idle timeout is enforced with `lastActivityAt`.
 */
export const sessions = pgTable(
  'sessions',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    familyId: uuid().notNull(),
    refreshTokenHash: text().notNull(),
    replacedBy: uuid(),
    userAgent: text(),
    ip: inet(),
    createdAt: createdAt(),
    lastActivityAt: tstz().notNull().defaultNow().$defaultFn(serverNow),
    expiresAt: tstz().notNull(),
    revokedAt: tstz(),
    revokeReason: text(),
  },
  (t) => [
    uniqueIndex('sessions_refresh_token_hash_uq').on(t.refreshTokenHash),
    index('sessions_user_idx').on(t.userId),
    index('sessions_family_idx').on(t.familyId),
  ],
);

/** One-time codes (stored hashed) for verification, login and password reset. */
export const oneTimeCodes = pgTable(
  'one_time_codes',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: otpPurpose().notNull(),
    codeHash: text().notNull(),
    attempts: integer().notNull().default(0),
    expiresAt: tstz().notNull(),
    consumedAt: tstz(),
    createdAt: createdAt(),
  },
  (t) => [
    index('one_time_codes_user_purpose_idx').on(t.userId, t.purpose),
    check('one_time_codes_attempts_nonneg', sql`${t.attempts} >= 0`),
  ],
);
