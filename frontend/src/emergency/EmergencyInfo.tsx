import { Phone } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { EmergencyCardField } from '../gql/graphql';
import { Badge, type BadgeTone } from '../ui/Badge';

/** What an emergency card shows: the scan's answer, or the patient's own preview of it. */
export interface EmergencyInfoData {
  shows: EmergencyCardField[];
  firstName?: string | null;
  lastName?: string | null;
  age?: number | null;
  gender?: string | null;
  bloodType?: string | null;
  allergies?: { name: string; severity: string; reaction?: string | null }[] | null;
  conditions?: { name: string }[] | null;
  emergencyContact?: { name: string; phone?: string | null; relation?: string | null } | null;
}

const SEVERITY_TONE: Record<string, BadgeTone> = { mild: 'neutral', moderate: 'warning', severe: 'critical', life_threatening: 'critical' };

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-line py-4 first:border-t-0 first:pt-0">
      <h2 className="text-sm font-semibold uppercase tracking-[0.04em] text-ink-muted">{title}</h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}

/**
 * The card's contents, most urgent first: allergies, then blood type, conditions and who to call.
 * Read on a phone by someone in a hurry, so it is large, plain and has a call button.
 */
export function EmergencyInfo({ data, headingLevel = 2 }: { data: EmergencyInfoData; headingLevel?: 2 | 3 }) {
  const { t } = useTranslation();
  const shows = new Set(data.shows);
  const H = headingLevel === 2 ? 'h2' : 'h3';
  const muted = (text: string) => <p className="text-ink-muted">{text}</p>;
  return (
    <div>
      {shows.has('name_age') && (
        <section className="pb-4">
          <H className="text-2xl font-semibold tracking-[-0.015em] text-ink">{[data.firstName, data.lastName].filter(Boolean).join(' ')}</H>
          <p className="mt-1 text-ink-muted">
            {[data.age != null && t('emergencyView.ageValue', { count: data.age }), data.gender && t(`sex.${data.gender}` as 'sex.male')].filter(Boolean).join(' · ')}
          </p>
        </section>
      )}
      {shows.has('allergies') && (
        <Block title={t('emergencyView.allergies')}>
          {data.allergies?.length ? (
            <ul className="flex flex-col gap-2">
              {data.allergies.map((a) => (
                <li key={a.name} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="text-lg font-semibold text-ink">{a.name}</span>
                  <Badge tone={SEVERITY_TONE[a.severity] ?? 'neutral'}>{t(`emergencyView.severity.${a.severity}` as 'emergencyView.severity.mild')}</Badge>
                  {a.reaction && <span className="basis-full text-ink-muted">{t('emergencyView.reaction', { reaction: a.reaction })}</span>}
                </li>
              ))}
            </ul>
          ) : (
            muted(t('emergencyView.noAllergies'))
          )}
        </Block>
      )}
      {shows.has('blood_type') && (
        <Block title={t('emergencyView.bloodType')}>
          {data.bloodType ? <p className="tabular text-3xl font-semibold text-ink">{data.bloodType}</p> : muted(t('emergencyCard.nothingRecorded'))}
        </Block>
      )}
      {shows.has('conditions') && (
        <Block title={t('emergencyView.conditions')}>
          {data.conditions?.length ? (
            <ul className="flex list-disc flex-col gap-1 ps-5 text-lg text-ink">
              {data.conditions.map((c) => (
                <li key={c.name}>{c.name}</li>
              ))}
            </ul>
          ) : (
            muted(t('emergencyView.noConditions'))
          )}
        </Block>
      )}
      {shows.has('emergency_contact') && (
        <Block title={t('emergencyView.contact')}>
          {data.emergencyContact ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-lg text-ink">
                <span className="font-semibold">{data.emergencyContact.name}</span>
                {data.emergencyContact.relation && <span className="text-ink-muted"> · {data.emergencyContact.relation}</span>}
                {data.emergencyContact.phone && (
                  <span dir="ltr" className="tabular block text-ink-muted">
                    {data.emergencyContact.phone}
                  </span>
                )}
              </p>
              {data.emergencyContact.phone && (
              <a
                href={`tel:${data.emergencyContact.phone.replace(/[^\d+]/g, '')}`}
                className="inline-flex h-11 items-center gap-2 rounded-md bg-id-700 px-4 font-medium text-on-bar hover:bg-id-800"
              >
                <Phone aria-hidden className="size-4" />
                {t('emergencyView.call', { name: data.emergencyContact.name })}
              </a>
              )}
            </div>
          ) : (
            muted(t('emergencyView.noContact'))
          )}
        </Block>
      )}
    </div>
  );
}
