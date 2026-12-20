import { useLazyQuery, useQuery } from '@apollo/client/react';
import type { TFunction } from 'i18next';
import { Filter, ShieldCheck, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { AuditEventsQuery, VerifyAuditChainQuery } from '../../admin/documents';
import { PageHeader } from '../../app/PageHeader';
import { PageError } from '../../app/PageStatus';
import type { AuditEventsQuery as AuditResult } from '../../gql/graphql';
import { readError } from '../../lib/errors';
import { formatDate, formatDateTime, formatTime } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { SelectField, TextField } from '../../ui/Field';
import { DataTable, type Column } from '../../ui/Table';

type Event = AuditResult['auditEvents'][number];
const PAGE = 50;
const ACTIONS = [
  'read',
  'create',
  'update',
  'delete',
  'login',
  'login_failed',
  'logout',
  'session_revoked',
  'consent_granted',
  'consent_changed',
  'consent_revoked',
  'break_glass',
  'emergency_access',
  'dispense',
  'interaction_override',
  'export',
] as const;
type Action = (typeof ACTIONS)[number];
/** Actions that say what happened on their own; the others read "Viewed patient record" and so on. */
const WITH_ENTITY = new Set<string>(['create', 'read', 'update', 'delete', 'export']);

/** `duration_minutes` and `durationMinutes` both read as "duration minutes". */
const humanize = (v: string) => v.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`);

/** A few readable words from an event's details: the section and basis of a read, an event name, and so on. */
export function summarizeDetails(details: unknown, t: TFunction): string {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return '';
  const parts: string[] = [];
  for (const [key, value] of Object.entries(details as Record<string, unknown>)) {
    if (value === null || value === undefined || typeof value === 'object') continue;
    if (key === 'section') parts.push(t(`sections.${value}` as 'sections.labs', { defaultValue: humanize(String(value)) }));
    else if (key === 'basis') parts.push(t(`accessLog.basis.${value}` as 'accessLog.basis.consent', { defaultValue: humanize(String(value)) }));
    else parts.push(`${humanize(key)}: ${typeof value === 'string' ? humanize(value) : String(value)}`);
  }
  return parts.slice(0, 4).join(' · ');
}

/** Dates in the form are whole days in the admin's time zone. */
const dayStart = (d: string) => (d ? new Date(`${d}T00:00:00`).toISOString() : undefined);
const dayEnd = (d: string) => (d ? new Date(`${d}T23:59:59.999`).toISOString() : undefined);

/** Search the audit trail by person, patient record, action and dates; and check that it is intact. */
export function AuditPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const actor = params.get('actor') ?? undefined;
  const patient = params.get('patient') ?? undefined;
  const action = (params.get('action') ?? '') as Action | '';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const [form, setForm] = useState({ action, from, to });
  const [exhausted, setExhausted] = useState(false);
  const filter = { actorUserId: actor, patientId: patient, action: action || undefined, from: dayStart(from), to: dayEnd(to), limit: PAGE };
  const { data, loading, error, refetch, fetchMore } = useQuery(AuditEventsQuery, { variables: { filter }, fetchPolicy: 'cache-and-network' });
  const [verify, verification] = useLazyQuery(VerifyAuditChainQuery, { fetchPolicy: 'network-only' });
  const [loadingOlder, setLoadingOlder] = useState(false);

  useEffect(() => {
    setForm({ action, from, to });
    setExhausted(false);
  }, [action, from, to, actor, patient]);

  const withParam = (key: string, value: string | undefined) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    return next;
  };
  const apply = (e: FormEvent) => {
    e.preventDefault();
    const next = new URLSearchParams(params);
    for (const key of ['action', 'from', 'to'] as const) {
      if (form[key]) next.set(key, form[key]);
      else next.delete(key);
    }
    setParams(next);
  };
  const events = data?.auditEvents ?? [];
  const showOlder = async () => {
    setLoadingOlder(true);
    try {
      const more = await fetchMore({
        variables: { filter: { ...filter, offset: events.length } },
        updateQuery: (prev, { fetchMoreResult }) => {
          const seen = new Set(prev.auditEvents.map((e) => e.id));
          return { auditEvents: [...prev.auditEvents, ...fetchMoreResult.auditEvents.filter((e) => !seen.has(e.id))] };
        },
      });
      if ((more.data?.auditEvents.length ?? 0) < PAGE) setExhausted(true);
    } finally {
      setLoadingOlder(false);
    }
  };
  // Remember names already shown, so a chip keeps its name while the next filter loads.
  const knownNames = useRef(new Map<string, string>());
  for (const e of events) if (e.actorUserId && e.actorName) knownNames.current.set(e.actorUserId, e.actorName);
  const actorName = (actor && knownNames.current.get(actor)) || t('admin.audit.onePerson');

  const columns: Column<Event>[] = [
    {
      key: 'when',
      header: t('admin.audit.columns.when'),
      cell: (e) => (
        <>
          {formatDate(e.occurredAt)}
          <span className="block text-sm text-ink-muted">{formatTime(e.occurredAt)}</span>
        </>
      ),
      nowrap: true,
    },
    {
      key: 'who',
      header: t('admin.audit.columns.who'),
      cell: (e) =>
        e.actorUserId ? (
          <>
            <Link to={`?${withParam('actor', e.actorUserId)}`} aria-label={t('admin.audit.onlyBy', { name: e.actorName ?? '' })} className="font-medium text-id-800 underline decoration-line-strong underline-offset-4 hover:decoration-id-700">
              {e.actorName}
            </Link>
            {e.actorRole && <span className="block text-sm text-ink-muted">{t(`roles.${e.actorRole}`)}</span>}
          </>
        ) : (
          <span className="text-ink-muted">{e.action === 'login_failed' ? t('admin.audit.unknownPerson') : t('admin.audit.system')}</span>
        ),
    },
    {
      key: 'what',
      header: t('admin.audit.columns.what'),
      cell: (e) => {
        const summary = summarizeDetails(e.details, t);
        return (
          <>
            <span className="font-medium">{t(`admin.audit.actions.${e.action}` as 'admin.audit.actions.read', { defaultValue: humanize(e.action) })}</span>
            {WITH_ENTITY.has(e.action) && <> {t(`admin.audit.entities.${e.entityType}` as 'admin.audit.entities.user', { defaultValue: humanize(e.entityType) })}</>}
            {summary && <span className="block text-sm text-ink-muted">{summary}</span>}
          </>
        );
      },
    },
    {
      key: 'patient',
      header: t('admin.audit.columns.patient'),
      cell: (e) =>
        e.patientId ? (
          <Link to={`?${withParam('patient', e.patientId)}`} aria-label={t('admin.audit.onlyPatient', { ref: e.patientId.slice(-6) })} className="font-mono text-sm text-id-800 underline decoration-line-strong underline-offset-4 hover:decoration-id-700">
            {t('admin.audit.patientRef', { ref: e.patientId.slice(-6) })}
          </Link>
        ) : (
          <span className="text-ink-muted">—</span>
        ),
      nowrap: true,
    },
  ];

  const check = verification.data?.verifyAuditChain;
  const chips = [
    actor && { key: 'actor', label: t('admin.audit.byPerson', { name: actorName }) },
    patient && { key: 'patient', label: t('admin.audit.aboutPatient') },
  ].filter(Boolean) as { key: string; label: string }[];
  const filtered = chips.length > 0 || !!action || !!from || !!to;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('admin.audit.title')}
        description={t('admin.audit.intro')}
        actions={
          <Button variant="secondary" icon={ShieldCheck} loading={verification.loading} onClick={() => void verify()}>
            {t('admin.audit.verify')}
          </Button>
        }
      />
      {check &&
        (check.valid ? (
          <Alert tone="success" title={t('admin.audit.intact')} announce>
            {t('admin.audit.intactBody', { count: check.checkedRows, time: formatDateTime(check.verifiedAt) })}
          </Alert>
        ) : (
          <Alert tone="critical" title={t('admin.audit.broken')} announce>
            {check.problem ? t(`admin.audit.brokenKind.${check.problem.kind}` as 'admin.audit.brokenKind.HASH_MISMATCH', { defaultValue: check.problem.detail }) : null}
          </Alert>
        ))}
      {verification.error && (
        <Alert tone="critical" title={t('common.loadFailed')} announce>
          {readError(verification.error).message || t('auth.errors.network')}
        </Alert>
      )}

      <form onSubmit={apply} aria-label={t('admin.audit.filters')} className="flex flex-wrap items-end gap-4">
        <SelectField label={t('admin.audit.action')} className="min-w-52" value={form.action} onChange={(e) => setForm((f) => ({ ...f, action: e.target.value as Action | '' }))}>
          <option value="">{t('admin.audit.anyAction')}</option>
          {ACTIONS.map((a) => (
            <option key={a} value={a}>
              {t(`admin.audit.actions.${a}`)}
            </option>
          ))}
        </SelectField>
        <TextField type="date" label={t('admin.audit.from')} value={form.from} max={form.to || undefined} onChange={(e) => setForm((f) => ({ ...f, from: e.target.value }))} />
        <TextField type="date" label={t('admin.audit.to')} value={form.to} min={form.from || undefined} onChange={(e) => setForm((f) => ({ ...f, to: e.target.value }))} />
        <Button type="submit" icon={Filter}>
          {t('admin.audit.apply')}
        </Button>
        {filtered && (
          <Button variant="ghost" onClick={() => setParams({})}>
            {t('admin.audit.clear')}
          </Button>
        )}
      </form>
      {chips.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {chips.map((c) => (
            <li key={c.key} className="inline-flex items-center gap-1 rounded-full border border-line bg-surface py-1 ps-3 pe-1 text-sm">
              {c.label}
              <button type="button" onClick={() => setParams(withParam(c.key, undefined))} aria-label={`${t('admin.audit.removeFilter')}: ${c.label}`} className="rounded-full p-1 text-ink-muted hover:bg-ground hover:text-ink">
                <X aria-hidden className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && !data ? (
        <PageError error={error} onRetry={() => void refetch()} />
      ) : (
        <>
          <DataTable caption={t('admin.audit.caption')} captionHidden columns={columns} rows={events} rowKey={(e) => e.id} loading={loading && !data} emptyMessage={t('admin.audit.empty')} stackTitle="what" />
          {events.length >= PAGE && !exhausted && (
            <Button variant="secondary" className="self-start" loading={loadingOlder} onClick={() => void showOlder()}>
              {t('admin.audit.older')}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
