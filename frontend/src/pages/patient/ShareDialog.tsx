import { useMutation, useQuery } from '@apollo/client/react';
import { Check } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { ConsentFieldsFragment, GranteeType, RecordCategory } from '../../gql/graphql';
import { readError } from '../../lib/errors';
import { formatDate } from '../../lib/format';
import { ChangeConsentMutation, DirectoryQuery, GrantConsentMutation, MyConsentsQuery } from '../../patient/documents';
import { inOrder, sectionsFor } from '../../patient/sections';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { CheckboxField, TextField } from '../../ui/Field';
import { cx } from '../../ui/cx';

type Duration = 'open' | 'week' | 'month' | 'quarter' | 'date';
interface Grantee {
  type: GranteeType;
  id: string;
  name: string;
  detail?: string;
}

export type ShareDialogMode = { kind: 'new' } | { kind: 'change'; consent: ConsentFieldsFragment };

interface ShareDialogProps {
  mode: ShareDialogMode | null;
  onClose: () => void;
  /** Recipients already shared with (active), so a second sharing isn't started by mistake. */
  activeGranteeIds: string[];
  onDone: (message: string) => void;
}

const TYPES: GranteeType[] = ['doctor', 'hospital', 'pharmacy'];
const DAYS: Record<Exclude<Duration, 'open' | 'date'>, number> = { week: 7, month: 30, quarter: 91 };

/** YYYY-MM-DD in local time, for <input type="date">. */
const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d;
};
/** Sharing lasts to the end of the chosen day, in the patient's own time zone. */
const endOfDay = (day: string) => new Date(`${day}T23:59:59.999`).toISOString();

/** Share with someone new, or change what an existing sharing covers and until when. */
export function ShareDialog({ mode, onClose, activeGranteeIds, onDone }: ShareDialogProps) {
  const { t } = useTranslation();
  const editing = mode?.kind === 'change' ? mode.consent : null;
  const [type, setType] = useState<GranteeType>('doctor');
  const [grantee, setGrantee] = useState<Grantee | null>(null);
  const [sections, setSections] = useState<RecordCategory[]>([]);
  const [duration, setDuration] = useState<Duration>('open');
  const [endDay, setEndDay] = useState('');
  const [errors, setErrors] = useState<{ who?: string; sections?: string; date?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const refetch = { refetchQueries: [{ query: MyConsentsQuery }], awaitRefetchQueries: true };
  const [grant, granting] = useMutation(GrantConsentMutation, refetch);
  const [change, changing] = useMutation(ChangeConsentMutation, refetch);

  // Start from the existing sharing when changing it, from a clean form otherwise.
  useEffect(() => {
    if (!mode) return;
    setErrors({});
    setFailure(null);
    if (mode.kind === 'change') {
      const c = mode.consent;
      setType(c.granteeType);
      setGrantee({ type: c.granteeType, id: c.granteeId, name: c.granteeName });
      setSections(inOrder(c.scopes));
      setDuration(c.expiresAt ? 'date' : 'open');
      setEndDay(c.expiresAt ? localDay(new Date(c.expiresAt)) : '');
    } else {
      setType('doctor');
      setGrantee(null);
      setSections([]);
      setDuration('open');
      setEndDay('');
    }
  }, [mode]);

  const available = sectionsFor(type);
  const toggle = (s: RecordCategory, on: boolean) => setSections((cur) => inOrder(on ? [...cur, s] : cur.filter((x) => x !== s)));
  const tomorrow = localDay(addDays(1));

  const expiresAt = (): string | null => {
    if (duration === 'open') return null;
    if (duration === 'date') return endOfDay(endDay);
    return endOfDay(localDay(addDays(DAYS[duration])));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFailure(null);
    const chosen = sections.filter((s) => available.includes(s));
    const next = {
      who: !grantee ? t('sharing.dialog.errors.who') : !editing && activeGranteeIds.includes(grantee.id) ? t('sharing.dialog.alreadySharing', { name: grantee.name }) : undefined,
      sections: chosen.length === 0 ? t('sharing.dialog.errors.sections') : undefined,
      date: duration === 'date' && (!endDay || endDay < tomorrow) ? t('sharing.dialog.errors.date') : undefined,
    };
    setErrors(next);
    const first = (['who', 'sections', 'date'] as const).find((k) => next[k]);
    if (first) {
      const area = formRef.current?.querySelector(`[data-field="${first}"]`);
      // The search box (not the doctor/hospital/pharmacy switch) is where "who" gets fixed.
      (area?.querySelector<HTMLElement>('input[type=search], input[type=checkbox], input[type=date]') ?? area?.querySelector<HTMLElement>('input, button'))?.focus();
      return;
    }
    try {
      if (editing) {
        await change({ variables: { id: editing.id, scopes: chosen, expiresAt: expiresAt() } });
        onDone(t('sharing.changed', { name: grantee!.name }));
      } else {
        await grant({ variables: { input: { granteeType: grantee!.type, granteeId: grantee!.id, scopes: chosen, expiresAt: expiresAt() } } });
        onDone(t('sharing.shared', { name: grantee!.name }));
      }
      onClose();
    } catch (error) {
      const info = readError(error);
      setFailure(info.code === 'NETWORK' ? t('auth.errors.network') : info.message);
    }
  };

  return (
    <Dialog
      open={mode !== null}
      onClose={onClose}
      title={editing ? t('sharing.dialog.changeTitle', { name: editing.granteeName }) : t('sharing.dialog.shareTitle')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="share-form" loading={granting.loading || changing.loading}>
            {editing ? t('sharing.dialog.saveChange') : t('sharing.dialog.save')}
          </Button>
        </>
      }
    >
      <form ref={formRef} id="share-form" noValidate onSubmit={submit} className="flex flex-col gap-6">
        {failure && <Alert tone="critical" title={t('common.saveFailed')} announce>{failure}</Alert>}

        {!editing && (
          <div data-field="who" className="flex flex-col gap-3">
            {grantee ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-id-200 bg-id-50 px-4 py-3">
                <div>
                  <p className="text-sm text-ink-muted">{t('sharing.dialog.chosen')}</p>
                  <p className="font-semibold">{grantee.name}</p>
                  {grantee.detail && <p className="text-sm text-ink-muted">{grantee.detail}</p>}
                </div>
                <Button size="sm" variant="secondary" onClick={() => setGrantee(null)}>
                  {t('sharing.dialog.chooseAnother')}
                </Button>
              </div>
            ) : (
              <Chooser
                error={errors.who}
                type={type}
                onType={(next) => {
                  setType(next);
                  setSections((cur) => cur.filter((s) => sectionsFor(next).includes(s)));
                }}
                onPick={(g) => {
                  setGrantee(g);
                  setErrors((e) => ({ ...e, who: undefined }));
                }}
              />
            )}
            {grantee && errors.who && <p role="alert" className="text-sm font-medium text-critical-700">{errors.who}</p>}
          </div>
        )}

        <fieldset data-field="sections" className="flex flex-col gap-3" aria-describedby={errors.sections ? 'share-sections-error' : undefined}>
          <legend className="mb-1 text-[0.9375rem] font-semibold text-ink">{t('sharing.dialog.what')}</legend>
          {type === 'pharmacy' && <p className="-mt-2 text-sm text-ink-muted">{t('sharing.dialog.whatHintPharmacy')}</p>}
          {available.length > 2 && (
            <div>
              <Button size="sm" variant="ghost" icon={Check} className="-ms-3" onClick={() => setSections(available)}>
                {t('sharing.dialog.selectAll')}
              </Button>
            </div>
          )}
          {available.map((s) => (
            <CheckboxField
              key={s}
              checked={sections.includes(s)}
              onChange={(e) => toggle(s, e.target.checked)}
              label={
                <>
                  <span className="font-medium">{t(`sections.${s}`)}</span>
                  <span className="block text-sm text-ink-muted">{t(`sectionHints.${s}`)}</span>
                </>
              }
            />
          ))}
          {errors.sections && (
            <p id="share-sections-error" className="text-sm font-medium text-critical-700">
              {errors.sections}
            </p>
          )}
        </fieldset>

        <fieldset data-field="date" className="flex flex-col gap-2">
          <legend className="mb-1 text-[0.9375rem] font-semibold text-ink">{t('sharing.dialog.until')}</legend>
          {(['open', 'week', 'month', 'quarter', 'date'] as const).map((d) => (
            <label key={d} className="flex cursor-pointer items-center gap-3 py-1">
              <input type="radio" name="duration" value={d} checked={duration === d} onChange={() => setDuration(d)} className="size-5 shrink-0 cursor-pointer accent-id-700" />
              <span>
                {t(`sharing.dialog.until${d === 'open' ? 'Open' : d === 'week' ? 'Week' : d === 'month' ? 'Month' : d === 'quarter' ? 'Quarter' : 'Date'}`)}
                {d !== 'open' && d !== 'date' && <span className="text-ink-muted"> · {formatDate(addDays(DAYS[d]))}</span>}
              </span>
            </label>
          ))}
          {duration === 'date' && (
            <TextField
              label={t('sharing.dialog.endDate')}
              type="date"
              dir="ltr"
              min={tomorrow}
              value={endDay}
              onChange={(e) => setEndDay(e.target.value)}
              error={errors.date}
              inputClassName="max-w-[12rem]"
              className="ms-8"
            />
          )}
          {duration !== 'date' && errors.date && <p className="text-sm font-medium text-critical-700">{errors.date}</p>}
        </fieldset>
      </form>
    </Dialog>
  );
}

/** Pick doctor, hospital or pharmacy, then search the directory by name. */
function Chooser({ type, error, onType, onPick }: { type: GranteeType; error?: string; onType: (t: GranteeType) => void; onPick: (g: Grantee) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const resultsId = useId();
  useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);
  const enabled = search.length >= 2;
  const { data, loading, error: searchError } = useQuery(DirectoryQuery, {
    variables: { search, doctors: type === 'doctor', hospitals: type === 'hospital', pharmacies: type === 'pharmacy' },
    skip: !enabled,
  });

  const results: Grantee[] =
    type === 'doctor'
      ? (data?.doctors ?? []).map((d) => ({ type, id: d.id, name: d.fullName, detail: [d.specialty, ...d.hospitals.map((h) => h.name)].join(' · ') }))
      : ((type === 'hospital' ? data?.hospitals : data?.pharmacies) ?? []).map((o) => ({ type, id: o.id, name: o.name, detail: `${o.city}, ${o.governorate}` }));

  return (
    <div className="flex flex-col gap-3">
      <fieldset>
        <legend className="mb-2 text-[0.9375rem] font-semibold text-ink">{t('sharing.dialog.who')}</legend>
        <div className="inline-flex rounded-md border border-control-line p-0.5">
          {TYPES.map((option) => (
            <label key={option} className={cx('cursor-pointer rounded-sm px-3 py-1.5 text-[0.9375rem] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-id-700', option === type ? 'bg-id-700 text-on-bar' : 'text-ink hover:bg-id-50')}>
              <input type="radio" name="grantee-type" className="sr-only" checked={option === type} onChange={() => onType(option)} />
              {t(`sharing.granteeType.${option}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <TextField
        label={t('sharing.dialog.search')}
        hint={t('sharing.dialog.searchHint')}
        type="search"
        autoComplete="off"
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-controls={resultsId}
        error={error}
      />
      <div id={resultsId} aria-live="polite">
        {enabled && loading && <p className="text-sm text-ink-muted">{t('sharing.dialog.searching')}</p>}
        {enabled && searchError && <p className="text-sm font-medium text-critical-700">{t('auth.errors.network')}</p>}
        {enabled && !loading && !searchError && results.length === 0 && <p className="text-sm text-ink-muted">{t('sharing.dialog.noMatches')}</p>}
        {results.length > 0 && (
          <ul aria-label={t('sharing.dialog.results')} className="flex max-h-64 flex-col divide-y divide-line overflow-y-auto rounded-md border border-line">
            {results.map((g) => (
              <li key={g.id}>
                <button type="button" onClick={() => onPick(g)} className="flex w-full px-4 py-3 text-start hover:bg-id-50">
                  <span>
                    <span className="block font-medium">{g.name}</span>
                    {g.detail && <span className="block text-sm text-ink-muted">{g.detail}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
