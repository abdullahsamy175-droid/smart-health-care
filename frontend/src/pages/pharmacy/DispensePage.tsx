import { useApolloClient, useMutation } from '@apollo/client/react';
import { History, PackageCheck, ScanLine, Search, Smartphone, UserCheck } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { PageHeader } from '../../app/PageHeader';
import type { PharmacyPrescriptionFieldsFragment } from '../../gql/graphql';
import { formatDate, formatDateTime } from '../../lib/format';
import { readError, type AppErrorInfo } from '../../lib/errors';
import { DispensePrescriptionMutation, normalizeCode, PrescriptionByCodeQuery } from '../../pharmacy/documents';
import { directions, PrescriptionCode, RX_TONE } from '../../record/prescriptions';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { CheckboxField, TextAreaField, TextField } from '../../ui/Field';

type Found = PharmacyPrescriptionFieldsFragment;
type Item = Found['prescription']['items'][number];

/**
 * The pharmacist's counter: the code the patient shows, then that prescription only. The code
 * stays on this page (never in the address), as it is the patient's consent for this one lookup.
 */
export function DispensePage() {
  const { t } = useTranslation();
  const client = useApolloClient();
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string>();
  const [searching, setSearching] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [failure, setFailure] = useState<AppErrorInfo>();
  const [found, setFound] = useState<{ code: string; data: Found } | null>(null);
  const [done, setDone] = useState<string>();
  // Bumped after each handover, so the form starts afresh with what is left.
  const [round, setRound] = useState(0);

  const reset = () => {
    setNotFound(false);
    setFailure(undefined);
    setDone(undefined);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    reset();
    const typed = value.trim();
    const code = typed ? normalizeCode(typed) : null;
    if (!code) {
      setError(t(typed ? 'pharmacy.codeInvalid' : 'pharmacy.codeMissing'));
      input.current?.focus();
      return;
    }
    setError(undefined);
    setValue(code);
    setSearching(true);
    setFound(null);
    try {
      const res = await client.query({ query: PrescriptionByCodeQuery, variables: { code }, fetchPolicy: 'network-only' });
      if (res.error) throw res.error;
      if (res.data) setFound({ code, data: res.data.prescriptionByCode });
    } catch (err) {
      const info = readError(err);
      if (info.code === 'NOT_FOUND') setNotFound(true);
      else if (info.field === 'code') setError(info.message);
      else setFailure(info);
    } finally {
      setSearching(false);
    }
  };

  const next = () => {
    reset();
    setFound(null);
    setValue('');
    input.current?.focus();
  };

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <PageHeader title={t('pharmacy.dispenseTitle')} description={t('pharmacy.dispenseIntro')} />

      <form noValidate onSubmit={submit} aria-label={t('pharmacy.dispenseTitle')} className="rounded-lg border border-line bg-surface p-5">
        <TextField
          ref={input}
          label={t('pharmacy.codeLabel')}
          hint={t('pharmacy.codeHint')}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          error={error}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          dir="ltr"
          maxLength={24}
          className="w-full max-w-lg"
          inputClassName="tabular text-start uppercase tracking-[0.06em]"
          action={
            <Button type="submit" icon={Search} loading={searching} className="h-11 shrink-0">
              {t('pharmacy.find')}
            </Button>
          }
        />
      </form>

      <div aria-live="polite" className="flex flex-col gap-4 empty:sr-only">
        {notFound && (
          <Alert tone="info" title={t('pharmacy.notFound')}>
            {t('pharmacy.notFoundBody')}
          </Alert>
        )}
        {failure && (
          <Alert tone="critical" title={t('common.loadFailed')}>
            {failure.code === 'NETWORK' ? t('auth.errors.network') : failure.message}
          </Alert>
        )}
        {done && (
          <Alert
            tone="success"
            title={done}
            action={
              <Button size="sm" variant="secondary" icon={ScanLine} onClick={next}>
                {t('pharmacy.nextPrescription')}
              </Button>
            }
          />
        )}
      </div>

      {!found && !notFound && !failure && <CounterSteps />}

      {found && (
        <PrescriptionAtCounter
          key={`${found.data.prescription.id}-${round}`}
          code={found.code}
          data={found.data}
          onDispensed={(data, message) => {
            setFound({ code: found.code, data });
            setRound((r) => r + 1);
            setDone(message);
          }}
        />
      )}
    </div>
  );
}

const STEPS = [
  { key: 'ask', icon: Smartphone },
  { key: 'check', icon: UserCheck },
  { key: 'give', icon: PackageCheck },
] as const;

/** Before a code is entered: what happens at the counter, in the order it happens. */
function CounterSteps() {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="steps-heading" className="rounded-lg border border-line bg-surface p-5">
      <h2 id="steps-heading" className="font-semibold">
        {t('pharmacy.steps.heading')}
      </h2>
      <ol className="mt-4 grid gap-4 sm:grid-cols-3">
        {STEPS.map(({ key, icon: Icon }, index) => (
          <li key={key} className="flex gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-id-50 text-id-800">
              <Icon aria-hidden className="size-5" />
            </span>
            <span className="flex flex-col">
              <span className="font-medium text-ink">
                <span className="tabular text-ink-muted">{index + 1}. </span>
                {t(`pharmacy.steps.${key}.title`)}
              </span>
              <span className="text-sm text-ink-muted">{t(`pharmacy.steps.${key}.body`)}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-5 border-t border-line pt-4 text-sm">
        <Link to="/pharmacy/history" className="inline-flex items-center gap-1.5 font-medium text-id-800 underline">
          <History aria-hidden className="size-4" />
          {t('pharmacy.steps.history')}
        </Link>
      </p>
    </section>
  );
}

function PrescriptionAtCounter({ code, data, onDispensed }: { code: string; data: Found; onDispensed: (data: Found, message: string) => void }) {
  const { t } = useTranslation();
  const rx = data.prescription;
  const p = data.patient;
  const open = data.signatureValid && (rx.status === 'issued' || rx.status === 'partially_dispensed');

  return (
    <section aria-labelledby="rx-heading" className="flex flex-col gap-5 rounded-lg border border-line bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="rx-heading" className="text-lg font-semibold">
            <PrescriptionCode code={rx.publicCode} />
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            {t('pharmacy.prescribedBy', { doctor: rx.doctorName })} · {t('pharmacy.issuedOn', { date: formatDate(rx.issuedAt) })} ·{' '}
            {rx.status === 'expired' ? t('pharmacy.expiredOn', { date: formatDate(rx.expiresAt) }) : t('pharmacy.validUntil', { date: formatDate(rx.expiresAt) })}
          </p>
        </div>
        <Badge tone={RX_TONE[rx.status]}>{t(`pharmacy.status.${rx.status}` as 'pharmacy.status.issued')}</Badge>
      </div>

      {!data.signatureValid && (
        <Alert tone="critical" title={t('pharmacy.tamperedTitle')}>
          {t('pharmacy.tamperedBody')}
        </Alert>
      )}
      {data.signatureValid && (rx.status === 'dispensed' || rx.status === 'cancelled' || rx.status === 'expired') && (
        <Alert tone={rx.status === 'dispensed' ? 'info' : 'warning'} title={t(`pharmacy.closedTitle.${rx.status}`)}>
          {t(`pharmacy.closedBody.${rx.status}`, { reason: rx.cancelReason ?? '', date: formatDate(rx.expiresAt) })}
        </Alert>
      )}

      <div className="rounded-md border border-id-200 bg-id-50 p-4">
        <h3 className="text-sm font-medium text-ink-muted">{t('pharmacy.patientHeading')}</h3>
        <p className="mt-1 text-xl font-semibold text-ink">
          {p.firstName} {p.lastName}
        </p>
        <p className="text-ink-muted">
          {[p.gender === 'male' || p.gender === 'female' ? t(`sex.${p.gender}`) : null, t('patient.age', { count: p.age })].filter(Boolean).join(' · ')}
        </p>
        <p className="mt-2 text-sm text-ink-muted">{t('pharmacy.patientIntro')}</p>
      </div>

      {data.allergyAlerts.map((a) => (
        <Alert key={a.medicationId} tone="critical" title={t('pharmacy.allergyTitle', { medication: a.medication, severity: t(`pharmacy.severity.${a.severity}` as 'pharmacy.severity.severe') })}>
          {t('pharmacy.allergyBody')}
        </Alert>
      ))}

      {rx.notes && (
        <div>
          <h3 className="text-sm font-medium text-ink-muted">{t('pharmacy.notesFromDoctor')}</h3>
          <p className="mt-1">{rx.notes}</p>
        </div>
      )}

      {data.dispensations.length > 0 && (
        <div>
          <h3 className="font-semibold">{t('pharmacy.earlierHeading')}</h3>
          <ul className="mt-2 flex flex-col divide-y divide-line rounded-md border border-line">
            {data.dispensations.map((d) => (
              <li key={d.id} className="px-4 py-3">
                <p className="text-sm text-ink-muted">
                  {formatDateTime(d.dispensedAt)} · {d.byYourPharmacy && d.dispensedBy ? t('pharmacy.earlierBy', { pharmacy: t('pharmacy.yourPharmacy'), name: d.dispensedBy }) : d.pharmacyName}
                </p>
                <p className="mt-0.5">{d.items.map((i) => t('pharmacy.givenLine', { medicine: [i.genericName, i.strength].filter(Boolean).join(' '), count: i.quantity })).join(', ')}</p>
                {d.notes && <p className="mt-0.5 text-sm text-ink-muted">{d.notes}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {open ? <DispenseForm code={code} data={data} onDispensed={onDispensed} /> : <Medicines items={rx.items} />}
    </section>
  );
}

const remainingOf = (i: Item) => Math.max(0, i.quantity - i.dispensedQuantity);

function MedicineName({ item }: { item: Item }) {
  return (
    <span>
      <span className="font-semibold">{item.genericName}</span>
      {item.strength && (
        <>
          {' '}
          <span className="text-ink-muted">{item.strength}</span>
        </>
      )}{' '}
      <span className="text-ink-muted">· {item.form}</span>
    </span>
  );
}

function ItemFacts({ item }: { item: Item }) {
  const { t } = useTranslation();
  return (
    <>
      <p className="text-sm text-ink-muted">{directions(item, t)}</p>
      {item.instructions && <p className="text-sm text-ink-muted">{item.instructions}</p>}
      <p className="mt-1 text-sm">
        {t('pharmacy.prescribed', { count: item.quantity })}
        {item.dispensedQuantity > 0 && <> · {t('pharmacy.alreadyGiven', { count: item.dispensedQuantity })}</>}
      </p>
    </>
  );
}

/** The medicines of a prescription that can't be dispensed now: what was prescribed and given. */
function Medicines({ items }: { items: Item[] }) {
  const { t } = useTranslation();
  return (
    <div>
      <h3 className="font-semibold">{t('pharmacy.medicinesHeading')}</h3>
      <ul className="mt-2 flex flex-col divide-y divide-line rounded-md border border-line">
        {items.map((i) => (
          <li key={i.id} className="px-4 py-3">
            <MedicineName item={i} />
            <ItemFacts item={i} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function DispenseForm({ code, data, onDispensed }: { code: string; data: Found; onDispensed: (data: Found, message: string) => void }) {
  const { t } = useTranslation();
  const items = data.prescription.items;
  const [give, setGive] = useState<Record<string, string>>(() => Object.fromEntries(items.map((i) => [i.id, String(remainingOf(i))])));
  const [itemErrors, setItemErrors] = useState<Record<string, string>>({});
  const [checkedPatient, setCheckedPatient] = useState(false);
  const [checkedAllergy, setCheckedAllergy] = useState(false);
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<{ patient?: string; allergy?: string; nothing?: string }>({});
  const [failure, setFailure] = useState<string>();
  const [dispense, { loading }] = useMutation(DispensePrescriptionMutation);
  const hasAllergy = data.allergyAlerts.length > 0;

  const amounts = items.map((i) => ({ item: i, raw: give[i.id] ?? '0' }));
  const all = amounts.every(({ item, raw }) => Number(raw) === remainingOf(item));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFailure(undefined);
    const nextItemErrors: Record<string, string> = {};
    const lines: { prescriptionItemId: string; quantity: number }[] = [];
    for (const { item, raw } of amounts) {
      const left = remainingOf(item);
      if (left === 0) continue;
      const n = raw.trim() === '' ? 0 : Number(raw);
      if (!Number.isInteger(n) || n < 0) nextItemErrors[item.id] = t('pharmacy.giveWhole');
      else if (n > left) nextItemErrors[item.id] = t('pharmacy.giveTooMany', { count: left });
      else if (n > 0) lines.push({ prescriptionItemId: item.id, quantity: n });
    }
    const nextErrors = {
      patient: checkedPatient ? undefined : t('pharmacy.checkedPatientMissing'),
      allergy: hasAllergy && !checkedAllergy ? t('pharmacy.checkedAllergyMissing') : undefined,
      nothing: Object.keys(nextItemErrors).length === 0 && lines.length === 0 ? t('pharmacy.nothingChosen') : undefined,
    };
    setItemErrors(nextItemErrors);
    setErrors(nextErrors);
    if (Object.keys(nextItemErrors).length || nextErrors.patient || nextErrors.allergy || nextErrors.nothing) {
      const first = document.querySelector<HTMLElement>('[data-dispense-form] [aria-invalid="true"]');
      first?.focus();
      return;
    }
    try {
      const { data: result } = await dispense({ variables: { code, items: lines, notes: notes.trim() || null } });
      if (!result) return;
      const updated = result.dispensePrescription;
      const stillDue = updated.prescription.items.filter((i) => remainingOf(i) > 0).length;
      onDispensed(updated, stillDue === 0 ? t('pharmacy.doneFull') : t('pharmacy.donePart', { count: stillDue }));
    } catch (err) {
      const info = readError(err);
      if (info.field?.startsWith('items.')) {
        const index = Number(info.field.split('.')[1]);
        const id = lines[index]?.prescriptionItemId;
        if (id) {
          setItemErrors({ [id]: info.message });
          return;
        }
      }
      setFailure(info.code === 'NETWORK' ? t('auth.errors.network') : info.message);
    }
  };

  return (
    <form noValidate onSubmit={submit} data-dispense-form className="flex flex-col gap-5">
      <div>
        <h3 className="font-semibold">{t('pharmacy.medicinesHeading')}</h3>
        <ul className="mt-2 flex flex-col divide-y divide-line rounded-md border border-line">
          {items.map((i) => {
            const left = remainingOf(i);
            return (
              <li key={i.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <MedicineName item={i} />
                  <ItemFacts item={i} />
                </div>
                {left === 0 ? (
                  <span className="self-start">
                    <Badge tone="success">{t('pharmacy.allGiven')}</Badge>
                  </span>
                ) : (
                  <TextField
                    label={t('pharmacy.giveNow')}
                    aria-label={t('pharmacy.giveNowOf', { medicine: i.genericName })}
                    hint={t('pharmacy.giveNowHint', { count: left })}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={left}
                    step={1}
                    value={give[i.id] ?? ''}
                    onChange={(e) => setGive((g) => ({ ...g, [i.id]: e.target.value }))}
                    error={itemErrors[i.id]}
                    className="w-full shrink-0 sm:w-52"
                    inputClassName="tabular"
                  />
                )}
              </li>
            );
          })}
        </ul>
        {errors.nothing && (
          <p role="alert" className="mt-2 text-sm font-medium text-critical-700">
            {errors.nothing}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <CheckboxField label={t('pharmacy.checkedPatient')} checked={checkedPatient} onChange={(e) => setCheckedPatient(e.target.checked)} error={errors.patient} />
        {hasAllergy && <CheckboxField label={t('pharmacy.checkedAllergy')} checked={checkedAllergy} onChange={(e) => setCheckedAllergy(e.target.checked)} error={errors.allergy} />}
      </div>

      <TextAreaField label={t('pharmacy.notes')} hint={t('pharmacy.notesHint')} optional value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} className="max-w-2xl" />

      {failure && <Alert tone="critical" title={t('common.saveFailed')} announce>{failure}</Alert>}

      <Button type="submit" icon={PackageCheck} loading={loading} className="self-start">
        {all ? t('pharmacy.dispenseAll') : t('pharmacy.dispensePart')}
      </Button>
    </form>
  );
}
