import { describe, expect, it } from 'vitest';
import type { Role } from '../auth/tokens.js';
import { type AccessMode, evaluateAccess, RECORD_CATEGORIES, type RecordCategory } from './policy.js';

/**
 * The approved record-access matrix, written out independently of the implementation:
 * what each role may read / write in ANOTHER person's record when the patient has consented
 * to every category. Consent can only narrow this, never widen it.
 */
const ALL = [...RECORD_CATEGORIES];
const CAP: Record<Exclude<Role, 'patient'>, Record<AccessMode, RecordCategory[]>> = {
  doctor: {
    read: ALL,
    write: ['encounters', 'diagnoses', 'prescriptions', 'labs', 'allergies', 'chronic_conditions', 'documents'],
  },
  hospital_staff: {
    read: ['demographics', 'encounters', 'labs', 'documents'],
    write: ['demographics', 'encounters', 'labs', 'documents'],
  },
  pharmacist: { read: ['demographics', 'prescriptions'], write: [] },
  admin: { read: [], write: [] },
};
const STAFF_ROLES = Object.keys(CAP) as Exclude<Role, 'patient'>[];
const MODES: AccessMode[] = ['read', 'write'];
const none = new Set<RecordCategory>();
const allScopes = new Set<RecordCategory>(ALL);

const facts = (over: Partial<Parameters<typeof evaluateAccess>[0]>) =>
  evaluateAccess({ role: 'doctor', mode: 'read', category: 'diagnoses', isSelf: false, consentScopes: none, breakGlass: false, ...over });

describe('record access matrix (role × category × read/write)', () => {
  for (const role of STAFF_ROLES) {
    for (const mode of MODES) {
      for (const category of ALL) {
        const inCap = CAP[role][mode].includes(category);

        it(`${role} ${mode} ${category}: ${inCap ? 'allowed with consent' : 'never'}`, () => {
          // Full consent: allowed only inside the role cap.
          const withConsent = facts({ role, mode, category, consentScopes: allScopes });
          expect(withConsent.allowed).toBe(inCap);
          if (withConsent.allowed) expect(withConsent.basis).toBe('consent');
          else expect(withConsent).toEqual({ allowed: false, reason: 'ROLE_NOT_PERMITTED' });

          // No consent and no break-glass: never.
          const bare = facts({ role, mode, category });
          expect(bare.allowed).toBe(false);
          if (!bare.allowed) expect(bare.reason).toBe(inCap ? 'NO_CONSENT' : 'ROLE_NOT_PERMITTED');

          // Break-glass works for doctors only, and still only inside the cap.
          const glass = facts({ role, mode, category, breakGlass: true });
          expect(glass.allowed).toBe(role === 'doctor' && inCap);
          if (glass.allowed) expect(glass.basis).toBe('break_glass');
        });
      }
    }
  }
});

describe('patients', () => {
  it.each(ALL)('read their own %s', (category) => {
    expect(facts({ role: 'patient', category, isSelf: true })).toEqual({ allowed: true, basis: 'self' });
  });

  it.each(ALL)('may write only demographics in their own record (%s)', (category) => {
    const d = facts({ role: 'patient', mode: 'write', category, isSelf: true });
    expect(d.allowed).toBe(category === 'demographics');
  });

  it.each(ALL)("never see another patient's %s, whatever the consents or break-glass", (category) => {
    for (const mode of MODES) {
      expect(facts({ role: 'patient', mode, category, consentScopes: allScopes, breakGlass: true })).toEqual({
        allowed: false,
        reason: 'NOT_OWN_RECORD',
      });
    }
  });
});

describe('consent scopes', () => {
  it('a consent only opens the categories it names', () => {
    const scopes = new Set<RecordCategory>(['diagnoses', 'labs']);
    for (const category of ALL) {
      expect(facts({ category, consentScopes: scopes }).allowed).toBe(scopes.has(category));
    }
  });

  it('can never widen a role: every subset of scopes stays inside the cap', () => {
    // 2^8 subsets × 4 roles × 2 modes × 8 categories
    for (let mask = 0; mask < 1 << ALL.length; mask++) {
      const scopes = new Set(ALL.filter((_, i) => mask & (1 << i)));
      for (const role of STAFF_ROLES) {
        for (const mode of MODES) {
          for (const category of ALL) {
            const d = facts({ role, mode, category, consentScopes: scopes });
            expect(d.allowed).toBe(scopes.has(category) && CAP[role][mode].includes(category));
          }
        }
      }
    }
  });
});

describe('requirements from the report', () => {
  it('a pharmacist cannot view diagnosis notes, only prescription data (§3.3.4)', () => {
    expect(facts({ role: 'pharmacist', category: 'diagnoses', consentScopes: allScopes }).allowed).toBe(false);
    expect(facts({ role: 'pharmacist', category: 'encounters', consentScopes: allScopes }).allowed).toBe(false);
    expect(facts({ role: 'pharmacist', category: 'prescriptions', consentScopes: allScopes }).allowed).toBe(true);
  });

  it('an admin sees no patient data at all (§1.4)', () => {
    for (const category of ALL) {
      expect(facts({ role: 'admin', category, consentScopes: allScopes, breakGlass: true }).allowed).toBe(false);
    }
  });

  it('a doctor with consent sees the full history (§1.4)', () => {
    for (const category of ALL) expect(facts({ role: 'doctor', category, consentScopes: allScopes }).allowed).toBe(true);
  });
});
