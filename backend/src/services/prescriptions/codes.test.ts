import { describe, expect, it } from 'vitest';
import { newPrescriptionCode, normalizePrescriptionCode, signPrescription, verifyPrescriptionSignature } from './codes.js';

describe('prescription codes', () => {
  it('look like RX-XXXX-XXXX-XXXX and are unique', () => {
    const codes = new Set(Array.from({ length: 2000 }, newPrescriptionCode));
    expect(codes.size).toBe(2000);
    for (const c of codes) expect(c).toMatch(/^RX-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
  });

  it('normalise what people type', () => {
    const code = 'RX-7K2M-9QXD-4HTW';
    expect(normalizePrescriptionCode(code)).toBe(code);
    expect(normalizePrescriptionCode('rx 7k2m 9qxd 4htw')).toBe(code);
    expect(normalizePrescriptionCode('7K2M9QXD4HTW')).toBe(code);
    expect(normalizePrescriptionCode('RX-OOOO-IIII-LLLL')).toBe('RX-0000-1111-1111');
    expect(normalizePrescriptionCode('RX-7K2M-9QXD-4HT')).toBeNull();
    expect(normalizePrescriptionCode('RX-7K2M-9QXD-4HTU')).toBeNull(); // U is not in the alphabet
    expect(normalizePrescriptionCode("'; drop table--")).toBeNull();
  });
});

describe('prescription signatures', () => {
  const rx = {
    id: '6f1f2a4e-0000-4000-8000-000000000001',
    publicCode: 'RX-7K2M-9QXD-4HTW',
    patientId: '6f1f2a4e-0000-4000-8000-000000000002',
    doctorId: '6f1f2a4e-0000-4000-8000-000000000003',
    issuedAt: new Date('2026-12-16T10:00:00.000Z'),
    expiresAt: new Date('2027-01-15T10:00:00.000Z'),
    items: [
      { medicationId: 'm1', dosage: '1 tablet', frequency: 'every 8 hours', route: 'oral', durationDays: 5, quantity: 15, instructions: null },
      { medicationId: 'm2', dosage: '5 ml', frequency: 'twice daily', route: null, durationDays: null, quantity: 1, instructions: 'after meals' },
    ],
  };

  it('verify the original, in any item order', () => {
    const sig = signPrescription(rx);
    expect(verifyPrescriptionSignature(rx, sig)).toBe(true);
    expect(verifyPrescriptionSignature({ ...rx, items: [...rx.items].reverse() }, sig)).toBe(true);
  });

  it('reject any change to what was prescribed', () => {
    const sig = signPrescription(rx);
    expect(verifyPrescriptionSignature({ ...rx, items: [{ ...rx.items[0]!, quantity: 150 }, rx.items[1]!] }, sig)).toBe(false);
    expect(verifyPrescriptionSignature({ ...rx, expiresAt: new Date('2028-01-01T00:00:00Z') }, sig)).toBe(false);
    expect(verifyPrescriptionSignature({ ...rx, patientId: '6f1f2a4e-0000-4000-8000-000000000009' }, sig)).toBe(false);
    expect(verifyPrescriptionSignature(rx, 'not-a-signature')).toBe(false);
  });
});
