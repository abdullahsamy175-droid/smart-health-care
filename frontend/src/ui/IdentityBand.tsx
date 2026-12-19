import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Guilloche } from './Guilloche';
import { NationalId } from './NationalId';

export interface IdentityBandProps {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  gender: string;
  bloodType?: string;
  /** Where the patient lives now (not the governorate in the ID, which is where they were born). */
  residence?: string | null;
  nationalId: string;
  /** Allergies, chronic conditions and other facts a clinician must see first. */
  criticalFacts?: ReactNode;
  /** What the viewer has been allowed to see (an AccessSummary); staff views only. */
  access?: ReactNode;
  actions?: ReactNode;
  /** The name's heading level: h1 on a patient's page, lower when the band sits inside a page. */
  headingLevel?: 'h1' | 'h2' | 'h3';
}

export function ageOn(dateOfBirth: string, today = new Date()): number {
  const dob = new Date(`${dateOfBirth.slice(0, 10)}T00:00:00Z`);
  let age = today.getUTCFullYear() - dob.getUTCFullYear();
  const m = today.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && today.getUTCDate() < dob.getUTCDate())) age--;
  return age;
}

/** Whose record this is, at a glance: the patient's card. */
export function IdentityBand({ firstName, lastName, dateOfBirth, gender, bloodType, residence, nationalId, criticalFacts, access, actions, headingLevel: Heading = 'h1' }: IdentityBandProps) {
  const { t } = useTranslation();
  const nameId = useId();
  const SubHeading = Heading === 'h1' ? 'h2' : Heading === 'h2' ? 'h3' : 'h4';
  // Each fact is isolated (<bdi>) so values such as "O+" keep their shape inside Arabic text.
  const meta = [
    gender === 'male' || gender === 'female' ? t(`sex.${gender}`) : undefined,
    t('patient.age', { count: ageOn(dateOfBirth) }),
    residence ?? undefined,
    bloodType && bloodType !== 'unknown' ? t('patient.bloodType', { type: bloodType }) : undefined,
  ].filter((m): m is string => Boolean(m));

  return (
    <section aria-labelledby={nameId} className="relative overflow-hidden rounded-lg border border-id-200 bg-id-50">
      <Guilloche />
      <div className="relative grid gap-6 p-5 md:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-start">
        <div className="min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <Heading id={nameId} className="text-[1.75rem] font-semibold leading-tight tracking-[-0.015em] text-ink">
                {firstName} {lastName}
              </Heading>
              <p className="mt-1 text-[0.9375rem] text-ink-muted">
                {meta.map((m, i) => (
                  <span key={m}>
                    {i > 0 && ' · '}
                    <bdi>{m}</bdi>
                  </span>
                ))}
              </p>
            </div>
            {actions}
          </div>
          <NationalId className="mt-5" value={nationalId} />
          {access && <div className="mt-5 border-t border-id-200 pt-3">{access}</div>}
        </div>
        {criticalFacts && (
          <div>
            <SubHeading className="sr-only">{t('patient.criticalFacts')}</SubHeading>
            <div className="flex flex-col gap-2">{criticalFacts}</div>
          </div>
        )}
      </div>
    </section>
  );
}
