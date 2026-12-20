/**
 * The emergency QR card (FR1.3, FR5.1). A patient turns it on and chooses what it shows; anyone
 * holding the QR can open a fast, read-only page with that and nothing else, without signing in.
 *
 * - The QR holds a token derived from the card's id with EMERGENCY_SECRET, so the patient can
 *   show the same QR again. Only the token's SHA-256 is stored and looked up.
 * - Replacing the card gives a new id, so the old QR stops working at once; so does turning it off.
 * - Every scan is audited (it appears in the patient's "Who viewed" log) and the patient is told,
 *   at most once per 10 minutes so a card scanned repeatedly in an emergency doesn't flood them.
 */
import { createHmac, randomUUID } from 'node:crypto';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { db } from '../../db/client.js';
import { emergencyAccessTokens, patientAllergies, patientChronicConditions, patients, medications } from '../../db/schema/index.js';
import { ageOn } from '../../lib/age.js';
import { sha256Hex } from '../../lib/crypto.js';
import { recordAudit } from '../audit/index.js';
import type { RequestMeta } from '../auth/sessions.js';
import { notify } from '../notifications/index.js';
import { audit, type Caller } from '../shared/caller.js';
import { notFound, parseInput } from '../shared/validation.js';

export const CARD_FIELDS = ['name_age', 'blood_type', 'allergies', 'conditions', 'emergency_contact'] as const;
export type CardField = (typeof CARD_FIELDS)[number];
const NOTIFY_GAP_MS = 10 * 60_000;
const TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;

const ShowsSchema = z.object({
  shows: z
    .array(z.enum(CARD_FIELDS))
    .min(1, 'Choose at least one thing for the card to show.')
    .transform((v) => CARD_FIELDS.filter((f) => v.includes(f))),
});

/** The QR's token for a card: 32 bytes of HMAC, base64url (43 characters). */
export function tokenFor(cardId: string): string {
  return createHmac('sha256', env.EMERGENCY_SECRET).update(`emergency-card:v1:${cardId}`).digest('base64url');
}

function ownPatientId(caller: Caller): string {
  if (!caller.actor.patientId) throw notFound('Your patient record');
  return caller.actor.patientId;
}

const toCard = (row: typeof emergencyAccessTokens.$inferSelect) => ({
  id: row.id,
  shows: row.shows as CardField[],
  createdAt: row.createdAt,
  lastUsedAt: row.lastUsedAt,
  token: tokenFor(row.id),
});

async function activeCard(patientId: string) {
  const [row] = await db
    .select()
    .from(emergencyAccessTokens)
    .where(and(eq(emergencyAccessTokens.patientId, patientId), isNull(emergencyAccessTokens.revokedAt)));
  return row;
}

/** The patient's active card, or null when it's off. */
export async function myEmergencyCard(caller: Caller) {
  const row = await activeCard(ownPatientId(caller));
  return row ? toCard(row) : null;
}

/** Turns the card on, or replaces it: any earlier QR stops working. */
export async function createEmergencyCard(caller: Caller, raw: unknown) {
  const patientId = ownPatientId(caller);
  const { shows } = parseInput(ShowsSchema, raw);
  const id = randomUUID();
  const row = await db.transaction(async (tx) => {
    const replaced = await tx
      .update(emergencyAccessTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(emergencyAccessTokens.patientId, patientId), isNull(emergencyAccessTokens.revokedAt)))
      .returning({ id: emergencyAccessTokens.id });
    const [created] = await tx.insert(emergencyAccessTokens).values({ id, patientId, tokenHash: sha256Hex(tokenFor(id)), shows }).returning();
    await audit(tx, caller, { action: 'create', entityType: 'emergency_card', entityId: id, patientId, details: { shows, replaces: replaced[0]?.id ?? null } });
    return created!;
  });
  return toCard(row);
}

/** Changes what the card shows; the QR stays the same. */
export async function updateEmergencyCard(caller: Caller, raw: unknown) {
  const patientId = ownPatientId(caller);
  const { shows } = parseInput(ShowsSchema, raw);
  const row = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(emergencyAccessTokens)
      .set({ shows })
      .where(and(eq(emergencyAccessTokens.patientId, patientId), isNull(emergencyAccessTokens.revokedAt)))
      .returning();
    if (!updated) throw notFound('Your emergency card');
    await audit(tx, caller, { action: 'update', entityType: 'emergency_card', entityId: updated.id, patientId, details: { shows } });
    return updated;
  });
  return toCard(row);
}

/** Turns the card off: its QR stops working at once. Returns true if there was one. */
export async function revokeEmergencyCard(caller: Caller) {
  const patientId = ownPatientId(caller);
  return db.transaction(async (tx) => {
    const [revoked] = await tx
      .update(emergencyAccessTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(emergencyAccessTokens.patientId, patientId), isNull(emergencyAccessTokens.revokedAt)))
      .returning({ id: emergencyAccessTokens.id });
    if (!revoked) return false;
    await audit(tx, caller, { action: 'delete', entityType: 'emergency_card', entityId: revoked.id, patientId });
    return true;
  });
}

/**
 * What a scan shows, or null for a token that is malformed, unknown, replaced or turned off
 * (all look the same, so a scan reveals nothing about cards that don't work).
 * `viewer` is the signed-in user scanning, if any; most scans are anonymous.
 */
export async function scanEmergencyCard(token: string, meta: RequestMeta, viewer: { userId: string; role: string } | null = null) {
  if (!TOKEN_FORMAT.test(token)) return null;
  const [card] = await db
    .select()
    .from(emergencyAccessTokens)
    .where(and(eq(emergencyAccessTokens.tokenHash, sha256Hex(token)), isNull(emergencyAccessTokens.revokedAt)));
  if (!card) return null;
  const shows = new Set(card.shows as CardField[]);
  const [p] = await db.select().from(patients).where(eq(patients.id, card.patientId));
  if (!p) return null;

  const allergies = shows.has('allergies')
    ? await db
        .select({ allergen: patientAllergies.allergen, medicationName: medications.genericName, severity: patientAllergies.severity, reaction: patientAllergies.reaction })
        .from(patientAllergies)
        .leftJoin(medications, eq(medications.id, patientAllergies.medicationId))
        .where(and(eq(patientAllergies.patientId, p.id), eq(patientAllergies.isActive, true)))
        .orderBy(desc(patientAllergies.severity))
    : null;
  const conditions = shows.has('conditions')
    ? await db
        .select({ name: patientChronicConditions.conditionName, icd10Code: patientChronicConditions.icd10Code })
        .from(patientChronicConditions)
        .where(and(eq(patientChronicConditions.patientId, p.id), eq(patientChronicConditions.isActive, true)))
        .orderBy(patientChronicConditions.conditionName)
    : null;

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.update(emergencyAccessTokens).set({ lastUsedAt: now }).where(eq(emergencyAccessTokens.id, card.id));
    await recordAudit(tx, {
      action: 'read',
      entityType: 'emergency_card',
      entityId: card.id,
      patientId: p.id,
      actorUserId: viewer?.userId ?? null,
      actorRole: (viewer?.role as never) ?? null,
      ip: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
      requestId: meta.requestId ?? null,
      details: { shows: [...shows] },
    });
    if (!card.lastUsedAt || now.getTime() - card.lastUsedAt.getTime() >= NOTIFY_GAP_MS) {
      await notify(tx, p.userId, {
        type: 'security',
        title: 'Your emergency card was opened',
        body: 'Someone scanned your emergency QR card. If you didn’t expect this, replace the card from your record.',
        data: { emergencyCardId: card.id },
      });
    }
  });

  return {
    firstName: shows.has('name_age') ? p.firstName : null,
    lastName: shows.has('name_age') ? p.lastName : null,
    age: shows.has('name_age') ? ageOn(p.dateOfBirth, now) : null,
    gender: shows.has('name_age') ? p.gender : null,
    bloodType: shows.has('blood_type') && p.bloodType !== 'unknown' ? p.bloodType : null, // "unknown" is shown as not recorded
    allergies: allergies?.map((a) => ({ name: a.medicationName ?? a.allergen, severity: a.severity, reaction: a.reaction })) ?? null,
    conditions,
    emergencyContact:
      shows.has('emergency_contact') && p.emergencyContactName
        ? { name: p.emergencyContactName, phone: p.emergencyContactPhone, relation: p.emergencyContactRelation }
        : null,
    shows: [...shows],
  };
}
