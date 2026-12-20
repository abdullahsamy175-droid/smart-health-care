import { useMutation, useQuery } from '@apollo/client/react';
import { ArrowLeft, Pill, Plus, Search, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import { PageHeader } from '../../app/PageHeader';
import { PageError, PageLoading } from '../../app/PageStatus';
import { CreatePrescriptionMutation, MedicationsQuery } from '../../doctor/documents';
import { usePatientRecord } from '../../record/usePatientRecord';
import type { MedicationsQuery as MedicationsResult, RecordAllergyFieldsFragment } from '../../gql/graphql';
import { readError } from '../../lib/errors';
import { formatDate } from '../../lib/format';
import { allergyName, SEVERITY_TONE } from '../../record/RecordSections';
import { Alert } from '../../ui/Alert';
import { Badge, type BadgeTone } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { SelectField, TextAreaField, TextField } from '../../ui/Field';

type Medication = MedicationsResult['medications'][number];

/** What the record page shows after a prescription is issued. */
export interface Issued {
  code: string;
  warnings: string[];
}

interface Finding {
  type: string;
  severity: string;
  medication: string;
  message: string;
}

interface Item {
  key: number;
  medication: Medication | null;
  dosage: string;
  frequency: string;
  route: string;
  duration: string;
  quantity: string;
  instructions: string;
}
type ItemErrors = Partial<Record<'medication' | 'dosage' | 'frequency' | 'duration' | 'quantity', string>>;

const ROUTES = ['', 'oral', 'inhaled', 'topical', 'injection', 'eye', 'other'] as const;
const VALID_DAYS = [7, 14, 30, 60, 90];
const FINDING_TONE: Record<string, BadgeTone> = { minor: 'neutral', moderate: 'warning', major: 'critical', contraindicated: 'critical' };

/** A sensible route from the medicine's form; the doctor can change it. */
const routeFor = (form: string) =>
  /tablet|capsule|syrup|suspension/i.test(form) ? 'oral' : /inhal/i.test(form) ? 'inhaled' : /inject/i.test(form) ? 'injection' : /cream|ointment|gel/i.test(form) ? 'topical' : /drop/i.test(form) ? 'eye' : '';

let nextKey = 1;
const emptyItem = (): Item => ({ key: nextKey++, medication: null, dosage: '', frequency: '', route: '', duration: '', quantity: '', instructions: '' });

const isWholeIn = (raw: string, min: number, max: number) => /^\d+$/.test(raw.trim()) && Number(raw) >= min && Number(raw) <= max;

/**
 * Writing a prescription. Hints appear as medicines are chosen (allergies and active
 * prescriptions this doctor can see); the server's safety check decides, and a serious finding
 * stops the prescription until the doctor gives a clinical reason, which is audited.
 */
export function PrescribePage() {
  const { patientId = '' } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { access, record, sections, has } = usePatientRecord(patientId);
  const [items, setItems] = useState<Item[]>(() => [emptyItem()]);
  const [errors, setErrors] = useState<Record<number, ItemErrors>>({});
  const [visit, setVisit] = useState<string>();
  const [validDays, setValidDays] = useState(30);
  const [notes, setNotes] = useState('');
  const [blocked, setBlocked] = useState<Finding[] | null>(null);
  const [override, setOverride] = useState('');
  const [overrideError, setOverrideError] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const overrideRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [create, { loading }] = useMutation(CreatePrescriptionMutation);

  useEffect(() => {
    if (blocked) overrideRef.current?.focus();
  }, [blocked]);

  if (access.loading && !access.data) return <PageLoading />;
  if (access.error && !access.data) return <PageError error={access.error} onRetry={() => void access.refetch()} />;
  if (record.loading && !record.data && sections.length > 0) return <PageLoading />;

  const rec = record.data?.patientRecord;
  const d = rec?.demographics ?? null;
  const name = d ? `${d.firstName} ${d.lastName}` : null;
  const back = (
    <Link to={`/doctor/patients/${patientId}`} className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-id-800 underline-offset-4 hover:underline">
      <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />
      {t('doctor.prescribe.back')}
    </Link>
  );

  if (!has('prescriptions')) {
    return (
      <div className="flex max-w-3xl flex-col gap-6">
        {back}
        <PageHeader title={t('doctor.prescribe.title')} />
        <Alert tone="warning" title={t('tabs.notSharedTitle', { section: t('sections.prescriptions') })}>
          {t('tabs.notSharedBody', { patient: name ?? t('doctor.record.nameHidden') })}
        </Alert>
      </div>
    );
  }

  const allergies = (rec?.allergies ?? []).filter((a) => a.isActive);
  const activeRx = (rec?.prescriptions ?? []).filter((p) => p.status === 'issued' || p.status === 'partially_dispensed');
  const visits = [...(rec?.encounters ?? [])].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)).slice(0, 20);
  const chosenVisit = visit ?? visits[0]?.id ?? '';

  const update = (key: number, change: Partial<Item>) => {
    setItems((list) => list.map((i) => (i.key === key ? { ...i, ...change } : i)));
    setBlocked(null); // the warnings were for what was sent; a change needs a fresh check
  };

  const validate = () => {
    const next: Record<number, ItemErrors> = {};
    for (const i of items) {
      const e: ItemErrors = {
        medication: i.medication ? undefined : t('doctor.prescribe.searchMissing'),
        dosage: i.dosage.trim() ? undefined : t('doctor.prescribe.dosageMissing'),
        frequency: i.frequency.trim() ? undefined : t('doctor.prescribe.frequencyMissing'),
        duration: i.duration.trim() && !isWholeIn(i.duration, 1, 365) ? t('doctor.prescribe.durationInvalid') : undefined,
        quantity: isWholeIn(i.quantity, 1, 10_000) ? undefined : t('doctor.prescribe.quantityInvalid'),
      };
      if (Object.values(e).some(Boolean)) next[i.key] = e;
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };
  // After errors render, move to the first field that needs attention.
  const focusFirstError = () => requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());

  const send = async (overrideReason?: string) => {
    setFailure(undefined);
    try {
      const { data } = await create({
        variables: {
          input: {
            patientId,
            encounterId: chosenVisit || null,
            validDays,
            notes: notes.trim() || null,
            overrideReason: overrideReason ?? null,
            items: items.map((i) => ({
              medicationId: i.medication!.id,
              dosage: i.dosage.trim(),
              frequency: i.frequency.trim(),
              route: i.route || null,
              durationDays: i.duration.trim() ? Number(i.duration) : null,
              quantity: Number(i.quantity),
              instructions: i.instructions.trim() || null,
            })),
          },
        },
        refetchQueries: ['PatientRecord', 'MyIssuedPrescriptions'],
      });
      const result = data!.createPrescription;
      const issued: Issued = { code: result.prescription.publicCode, warnings: result.warnings.map((w) => w.message) };
      navigate(`/doctor/patients/${patientId}`, { state: { issued } });
    } catch (err) {
      const info = readError(err);
      if (info.code === 'INTERACTION_WARNING') {
        setBlocked((info.extensions.findings as Finding[] | undefined) ?? []);
        return;
      }
      const m = info.field && /^items\.(\d+)\.(\w+)$/.exec(info.field);
      if (m) {
        const item = items[Number(m[1])];
        const field = m[2] === 'medicationId' ? 'medication' : m[2] === 'durationDays' ? 'duration' : (m[2] as keyof ItemErrors);
        if (item) {
          setErrors({ [item.key]: { [field]: info.message } });
          focusFirstError();
          return;
        }
      }
      setFailure(info.code === 'NETWORK' ? t('auth.errors.network') : info.message);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!validate()) {
      focusFirstError();
      return;
    }
    void send();
  };

  const submitOverride = () => {
    if (!override.trim()) {
      setOverrideError(t('doctor.prescribe.overrideMissing'));
      overrideRef.current?.focus();
      return;
    }
    setOverrideError(undefined);
    void send(override.trim());
  };

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      {back}
      <PageHeader title={t('doctor.prescribe.title')} description={name ? t('doctor.prescribe.for', { name }) : t('doctor.record.nameHidden')} />

      <section aria-labelledby="allergies-heading" className="rounded-lg border border-line bg-surface p-5">
        <h2 id="allergies-heading" className="font-semibold">
          {t('doctor.prescribe.allergiesHeading')}
        </h2>
        {!has('allergies') ? (
          <p className="mt-1 text-ink-muted">{t('doctor.prescribe.allergiesHidden')}</p>
        ) : allergies.length === 0 ? (
          <p className="mt-1 text-ink-muted">{t('doctor.prescribe.noAllergies')}</p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-2">
            {allergies.map((a) => (
              <li key={a.id}>
                <Badge tone={SEVERITY_TONE[a.severity]}>{t('record.allergyBadge', { severity: t(`record.severity.${a.severity}` as 'record.severity.mild'), name: allergyName(a) })}</Badge>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-5">
        {failure && (
          <Alert tone="critical" title={t('common.saveFailed')} announce>
            {failure}
          </Alert>
        )}

        {items.map((item, index) => (
          <MedicineCard
            key={item.key}
            n={index + 1}
            item={item}
            errors={errors[item.key] ?? {}}
            onChange={(change) => update(item.key, change)}
            onRemove={items.length > 1 ? () => setItems((list) => list.filter((i) => i.key !== item.key)) : undefined}
            allergyHits={item.medication ? allergies.filter((a) => matchesAllergy(a, item.medication!)) : []}
            alreadyActive={Boolean(item.medication && activeRx.some((p) => p.items.some((x) => x.medicationId === item.medication!.id)))}
            duplicate={Boolean(item.medication && items.filter((x) => x.medication?.id === item.medication!.id).length > 1)}
          />
        ))}

        <Button variant="secondary" icon={Plus} className="self-start" onClick={() => setItems((list) => [...list, emptyItem()])}>
          {t('doctor.prescribe.addMedicine')}
        </Button>

        <div className="grid gap-4 rounded-lg border border-line bg-surface p-5 sm:grid-cols-2">
          {visits.length > 0 && (
            <SelectField label={t('doctor.prescribe.visit')} optional value={chosenVisit} onChange={(e) => setVisit(e.target.value)}>
              {visits.map((v) => (
                <option key={v.id} value={v.id}>
                  {formatDate(v.occurredAt)}
                  {v.chiefComplaint ? ` · ${v.chiefComplaint}` : ''}
                </option>
              ))}
              <option value="">{t('doctor.prescribe.noVisit')}</option>
            </SelectField>
          )}
          <SelectField label={t('doctor.prescribe.validFor')} value={String(validDays)} onChange={(e) => setValidDays(Number(e.target.value))}>
            {VALID_DAYS.map((n) => (
              <option key={n} value={n}>
                {t('doctor.prescribe.validDays', { count: n })}
              </option>
            ))}
          </SelectField>
          <TextAreaField label={t('doctor.prescribe.notes')} optional value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} className="sm:col-span-2" />
        </div>

        {blocked ? (
          <div className="flex flex-col gap-4 rounded-lg border-2 border-critical-700 bg-surface p-5">
            <Alert tone="critical" title={t('doctor.prescribe.blockedTitle')} announce>
              {t('doctor.prescribe.blockedBody')}
            </Alert>
            <ul className="flex flex-col gap-2">
              {blocked.map((f, i) => (
                <li key={i} className="flex flex-wrap items-start gap-2">
                  <Badge tone={FINDING_TONE[f.severity] ?? 'warning'}>{t(`doctor.prescribe.severity.${f.severity}` as 'doctor.prescribe.severity.major', { defaultValue: f.severity })}</Badge>
                  <span>{f.message}</span>
                </li>
              ))}
            </ul>
            <TextAreaField ref={overrideRef} label={t('doctor.prescribe.overrideReason')} value={override} onChange={(e) => setOverride(e.target.value)} error={overrideError} maxLength={1000} />
            <div className="flex flex-wrap gap-2">
              <Button variant="danger" loading={loading} onClick={submitOverride}>
                {t('doctor.prescribe.override')}
              </Button>
              <Button variant="secondary" onClick={() => setBlocked(null)}>
                {t('common.cancel')}
              </Button>
            </div>
          </div>
        ) : (
          <Button type="submit" icon={Pill} loading={loading} className="self-start">
            {t('doctor.prescribe.issue')}
          </Button>
        )}
      </form>
    </div>
  );
}

const matchesAllergy = (a: RecordAllergyFieldsFragment, m: Medication) => a.medicationId === m.id || a.allergen.trim().toLowerCase() === m.genericName.toLowerCase();

function MedicineCard({
  n,
  item,
  errors,
  onChange,
  onRemove,
  allergyHits,
  alreadyActive,
  duplicate,
}: {
  n: number;
  item: Item;
  errors: ItemErrors;
  onChange: (change: Partial<Item>) => void;
  onRemove?: () => void;
  allergyHits: RecordAllergyFieldsFragment[];
  alreadyActive: boolean;
  duplicate: boolean;
}) {
  const { t } = useTranslation();
  const headingId = useId();
  const m = item.medication;
  return (
    <fieldset aria-labelledby={headingId} className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id={headingId} className="font-semibold">
          {t('doctor.prescribe.medicine', { n })}
        </h2>
        {onRemove && (
          <Button size="sm" variant="ghost" icon={Trash2} onClick={onRemove} aria-label={t('doctor.prescribe.removeMedicine', { n })}>
            {t('common.remove')}
          </Button>
        )}
      </div>

      {m ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-id-200 bg-id-50 px-4 py-3">
          <p>
            <span className="font-semibold">{m.genericName}</span>
            {m.strength && <> <span className="text-ink-muted">{m.strength}</span></>}{' '}
            <span className="text-ink-muted">· {m.form}</span>
            {m.brandName && <span className="block text-sm text-ink-muted">{m.brandName}</span>}
          </p>
          <Button size="sm" variant="secondary" onClick={() => onChange({ medication: null })}>
            {t('doctor.prescribe.change')}
          </Button>
        </div>
      ) : (
        <MedicineSearch error={errors.medication} onPick={(med) => onChange({ medication: med, route: item.route || routeFor(med.form) })} />
      )}

      {allergyHits.map((a) => (
        <Alert key={a.id} tone="critical" title={t('doctor.prescribe.allergyHint', { severity: t(`record.severity.${a.severity}` as 'record.severity.mild').toLowerCase(), name: allergyName(a) })}>
          {a.reaction}
        </Alert>
      ))}
      {alreadyActive && m && <Alert tone="warning" title={t('doctor.prescribe.duplicateHint', { name: m.genericName })} />}
      {duplicate && m && <Alert tone="warning" title={t('doctor.prescribe.duplicateItem', { name: m.genericName })} />}

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t('doctor.prescribe.dosage')} hint={t('doctor.prescribe.dosageHint')} value={item.dosage} onChange={(e) => onChange({ dosage: e.target.value })} error={errors.dosage} maxLength={100} />
        <TextField label={t('doctor.prescribe.frequency')} hint={t('doctor.prescribe.frequencyHint')} value={item.frequency} onChange={(e) => onChange({ frequency: e.target.value })} error={errors.frequency} maxLength={100} />
        <SelectField label={t('doctor.prescribe.route')} optional value={item.route} onChange={(e) => onChange({ route: e.target.value })}>
          {ROUTES.map((r) => (
            <option key={r} value={r}>
              {t(`doctor.prescribe.routes.${r || 'none'}`)}
            </option>
          ))}
        </SelectField>
        <div className="grid grid-cols-2 gap-4">
          <TextField label={t('doctor.prescribe.duration')} optional inputMode="numeric" value={item.duration} onChange={(e) => onChange({ duration: e.target.value })} error={errors.duration} maxLength={3} />
          <TextField label={t('doctor.prescribe.quantity')} inputMode="numeric" value={item.quantity} onChange={(e) => onChange({ quantity: e.target.value })} error={errors.quantity} maxLength={5} />
        </div>
        <TextAreaField label={t('doctor.prescribe.instructions')} optional value={item.instructions} onChange={(e) => onChange({ instructions: e.target.value })} maxLength={500} className="sm:col-span-2" rows={2} />
      </div>
    </fieldset>
  );
}

/** Search the catalogue by name; results are buttons, so a keyboard or screen reader can pick one. */
function MedicineSearch({ error, onPick }: { error?: string; onPick: (m: Medication) => void }) {
  const { t } = useTranslation();
  const [term, setTerm] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setDebounced(term.trim()), 250);
    return () => clearTimeout(id);
  }, [term]);
  const ready = debounced.length >= 2;
  const { data, loading } = useQuery(MedicationsQuery, { variables: { search: debounced }, skip: !ready });
  const results = ready ? (data?.medications ?? []) : [];
  const listId = useId();

  return (
    <div className="flex flex-col gap-2">
      <TextField
        label={t('doctor.prescribe.search')}
        hint={t('doctor.prescribe.searchHint')}
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        error={error}
        type="search"
        autoComplete="off"
        aria-controls={ready ? listId : undefined}
      />
      <div aria-live="polite" className="text-sm text-ink-muted">
        {ready && loading && !data ? (
          <span className="inline-flex items-center gap-1.5">
            <Search aria-hidden className="size-4" />
            {t('doctor.prescribe.searching')}
          </span>
        ) : ready && results.length === 0 && !loading ? (
          t('doctor.prescribe.noMatches', { term: debounced })
        ) : null}
      </div>
      {results.length > 0 && (
        <ul id={listId} aria-label={t('doctor.prescribe.results', { term: debounced })} className="flex max-h-72 flex-col divide-y divide-line overflow-y-auto rounded-md border border-line">
          {results.map((m) => (
            <li key={m.id}>
              <button type="button" onClick={() => onPick(m)} className="flex w-full flex-col items-start px-4 py-2.5 text-start hover:bg-id-50 focus-visible:bg-id-50">
                <span>
                  <span className="font-medium">{m.genericName}</span>
                  {m.strength && <> <span className="text-ink-muted">{m.strength}</span></>}{' '}
                  <span className="text-ink-muted">· {m.form}</span>
                </span>
                {m.brandName && <span className="text-sm text-ink-muted">{m.brandName}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
