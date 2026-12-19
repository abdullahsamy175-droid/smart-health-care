/**
 * Prescription codes and signatures.
 *
 * Code: "RX-" + 12 characters of Crockford base32 (60 random bits), e.g. RX-7K2M-9QXD-4HTW.
 * Easy to read aloud, no 0/O or 1/I/L confusion, and far too many to guess.
 *
 * Signature: HMAC-SHA256 over the prescription's contents, so any change to what was prescribed
 * after it was issued (for example directly in the database) is detected at the pharmacy.
 */
import { createHmac, randomInt } from 'node:crypto';
import { env } from '../../config/env.js';
import { canonicalJson } from '../../lib/canonicalJson.js';
import { hmacSha256Hex, timingSafeEqualHex } from '../../lib/crypto.js';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function newPrescriptionCode(): string {
  let s = '';
  for (let i = 0; i < 12; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return `RX-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

/** Accepts what people type: any case, spaces or dashes, O for 0 and I/L for 1. Null if it can't be a code. */
export function normalizePrescriptionCode(input: string): string | null {
  let s = input.toUpperCase().replace(/[\s-]/g, '');
  if (s.startsWith('RX')) s = s.slice(2);
  s = s.replace(/O/g, '0').replace(/[IL]/g, '1');
  if (!/^[0-9A-HJKMNP-TV-Z]{12}$/.test(s)) return null;
  return `RX-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

const signingKey = createHmac('sha256', env.JWT_SECRET).update('prescription-signature:v1').digest();

export interface SignedContent {
  id: string;
  publicCode: string;
  patientId: string;
  doctorId: string;
  issuedAt: Date;
  expiresAt: Date;
  items: Array<{
    medicationId: string;
    dosage: string;
    frequency: string;
    route: string | null;
    durationDays: number | null;
    quantity: number;
    instructions: string | null;
  }>;
}

function payload(p: SignedContent): string {
  return canonicalJson({
    v: 1,
    id: p.id,
    publicCode: p.publicCode,
    patientId: p.patientId,
    doctorId: p.doctorId,
    issuedAt: p.issuedAt.toISOString(),
    expiresAt: p.expiresAt.toISOString(),
    // Order-independent: the database does not promise item order.
    items: p.items
      .map((i) => ({
        medicationId: i.medicationId,
        dosage: i.dosage,
        frequency: i.frequency,
        route: i.route,
        durationDays: i.durationDays,
        quantity: i.quantity,
        instructions: i.instructions,
      }))
      .map((i) => canonicalJson(i))
      .sort(),
  });
}

export const signPrescription = (p: SignedContent) => hmacSha256Hex(signingKey, payload(p));
export const verifyPrescriptionSignature = (p: SignedContent, signature: string) =>
  /^[0-9a-f]{64}$/.test(signature) && timingSafeEqualHex(signPrescription(p), signature);
