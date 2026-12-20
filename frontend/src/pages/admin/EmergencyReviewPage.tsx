import { useMutation, useQuery } from '@apollo/client/react';
import { Check, ScrollText, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { BreakGlassAccessesQuery, ReviewBreakGlassMutation } from '../../admin/documents';
import { PageHeader } from '../../app/PageHeader';
import { PageError, PageLoading } from '../../app/PageStatus';
import type { BreakGlassAccessesQuery as AccessesResult, BreakGlassOutcome } from '../../gql/graphql';
import { readError } from '../../lib/errors';
import { formatDate, formatDateTime } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button, ButtonLink } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { TextAreaField } from '../../ui/Field';
import { DataTable, type Column } from '../../ui/Table';

type Access = AccessesResult['breakGlassAccesses'][number];

const minutesBetween = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60_000);
/** The audit trail of what the doctor did to this patient's record from the start of the access. */
const auditLink = (a: Access) => `/admin/audit?actor=${a.doctorUserId}&patient=${a.patientId}&from=${a.startedAt.slice(0, 10)}`;

function ReviewDialog({ access, outcome, open, onClose, onSaved }: { access: Access; outcome: BreakGlassOutcome; open: boolean; onClose: () => void; onSaved: (message: string) => void }) {
  const { t } = useTranslation();
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const input = useRef<HTMLTextAreaElement>(null);
  const [review, { loading }] = useMutation(ReviewBreakGlassMutation, { refetchQueries: ['BreakGlassAccesses', 'PendingReviews'], awaitRefetchQueries: true });

  useEffect(() => {
    if (!open) return;
    setNotes('');
    setError(undefined);
    setFailure(undefined);
  }, [open, access.id, outcome]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFailure(undefined);
    if (outcome === 'not_justified' && !notes.trim()) {
      setError(t('admin.emergency.dialog.notesRequired'));
      input.current?.focus();
      return;
    }
    setError(undefined);
    try {
      await review({ variables: { id: access.id, outcome, notes: notes.trim() || null } });
      const label = outcome === 'justified' ? t('admin.emergency.justified') : t('admin.emergency.notJustified');
      onSaved(t('admin.emergency.dialog.saved', { name: access.doctorName, outcome: label.toLowerCase() }));
      onClose();
    } catch (err) {
      const problem = readError(err);
      setFailure(problem.code === 'NETWORK' ? t('auth.errors.network') : problem.message);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={outcome === 'justified' ? t('admin.emergency.dialog.justifiedTitle') : t('admin.emergency.dialog.notJustifiedTitle')}
      description={t('admin.emergency.dialog.description', { name: access.doctorName, reason: access.reason })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="review-form" variant={outcome === 'justified' ? 'primary' : 'danger'} loading={loading}>
            {t('admin.emergency.dialog.save')}
          </Button>
        </>
      }
    >
      <form id="review-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
        {failure && (
          <Alert tone="critical" title={t('common.saveFailed')} announce>
            {failure}
          </Alert>
        )}
        <TextAreaField
          ref={input}
          label={t('admin.emergency.dialog.notes')}
          hint={t('admin.emergency.dialog.notesHint')}
          optional={outcome === 'justified'}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          error={error}
          rows={3}
          maxLength={1000}
        />
      </form>
    </Dialog>
  );
}

function WaitingCard({ access, onReview }: { access: Access; onReview: (outcome: BreakGlassOutcome) => void }) {
  const { t } = useTranslation();
  const open = new Date(access.expiresAt).getTime() > Date.now();
  const headingId = `access-${access.id}`;
  return (
    <article aria-labelledby={headingId} className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h3 id={headingId} className="text-lg font-semibold">
          {access.doctorName}
        </h3>
        {open && <Badge tone="warning">{t('admin.emergency.stillOpen')}</Badge>}
      </div>
      <p className="text-[0.9375rem] text-ink-muted">{t('admin.emergency.started', { when: formatDateTime(access.startedAt), minutes: minutesBetween(access.startedAt, access.expiresAt) })}</p>
      <figure className="border-s-4 border-warning-700 ps-3">
        <figcaption className="text-sm font-medium text-ink-muted">{t('admin.emergency.reason')}</figcaption>
        <blockquote className="mt-0.5">{access.reason}</blockquote>
      </figure>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" icon={Check} onClick={() => onReview('justified')}>
          {t('admin.emergency.justified')}
        </Button>
        <Button size="sm" variant="secondary" icon={X} onClick={() => onReview('not_justified')}>
          {t('admin.emergency.notJustified')}
        </Button>
        <ButtonLink size="sm" variant="ghost" icon={ScrollText} to={auditLink(access)} aria-label={t('admin.emergency.whatOpenedBy', { name: access.doctorName })}>
          {t('admin.emergency.whatOpened')}
        </ButtonLink>
      </div>
    </article>
  );
}

/** Every emergency (break-glass) access: the ones still to judge first, then the reviewed ones. */
export function EmergencyReviewPage() {
  const { t } = useTranslation();
  const { data, loading, error, refetch } = useQuery(BreakGlassAccessesQuery, { fetchPolicy: 'cache-and-network' });
  const [reviewing, setReviewing] = useState<{ access: Access; outcome: BreakGlassOutcome }>();
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<string>();
  // The reviewed card leaves the list, taking the button that opened the dialog with it.
  const waitingHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (notice) waitingHeading.current?.focus();
  }, [notice]);

  if (loading && !data) return <PageLoading />;
  if (error && !data) return <PageError error={error} onRetry={() => void refetch()} />;
  const all = data?.breakGlassAccesses ?? [];
  const waiting = all.filter((a) => !a.reviewedAt);
  const reviewed = all.filter((a) => a.reviewedAt);

  const columns: Column<Access>[] = [
    { key: 'started', header: t('admin.emergency.columns.started'), cell: (a) => formatDateTime(a.startedAt), sortValue: (a) => a.startedAt, nowrap: true },
    { key: 'doctor', header: t('admin.emergency.columns.doctor'), cell: (a) => <span className="font-medium">{a.doctorName}</span>, sortValue: (a) => a.doctorName },
    { key: 'reason', header: t('admin.emergency.columns.reason'), cell: (a) => a.reason },
    {
      key: 'outcome',
      header: t('admin.emergency.columns.outcome'),
      cell: (a) => (
        <>
          {a.outcome === 'not_justified' ? <Badge tone="critical">{t('admin.emergency.notJustified')}</Badge> : <Badge tone="success">{t('admin.emergency.justified')}</Badge>}
          {a.reviewNotes && <span className="mt-1 block text-sm text-ink-muted">{a.reviewNotes}</span>}
        </>
      ),
    },
    {
      key: 'reviewed',
      header: t('admin.emergency.columns.reviewed'),
      cell: (a) => (
        <>
          {formatDate(a.reviewedAt!)}
          {a.reviewedByName && <span className="block text-sm text-ink-muted">{t('admin.emergency.reviewedBy', { name: a.reviewedByName })}</span>}
        </>
      ),
      nowrap: true,
    },
  ];

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t('admin.emergency.title')} description={t('admin.emergency.intro')} />
      {notice && <Alert tone="success" title={notice} announce />}
      <section aria-labelledby="waiting-heading" className="flex flex-col gap-4">
        <h2 ref={waitingHeading} tabIndex={-1} id="waiting-heading" className="text-xl font-semibold outline-none">
          {t('admin.emergency.waiting')} <span className="font-normal text-ink-muted">({waiting.length})</span>
        </h2>
        {waiting.length ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {waiting.map((a) => (
              <WaitingCard
                key={a.id}
                access={a}
                onReview={(outcome) => {
                  setReviewing({ access: a, outcome });
                  setOpen(true);
                }}
              />
            ))}
          </div>
        ) : (
          <Alert tone="success" title={t('admin.emergency.noneWaiting')} />
        )}
      </section>
      <section aria-labelledby="reviewed-heading" className="flex flex-col gap-4">
        <h2 id="reviewed-heading" className="text-xl font-semibold">
          {t('admin.emergency.reviewed')}
        </h2>
        <DataTable
          caption={t('admin.emergency.reviewedCaption')}
          captionHidden
          columns={columns}
          rows={reviewed}
          rowKey={(a) => a.id}
          emptyMessage={t('admin.emergency.noneReviewed')}
          initialSort={{ key: 'started', direction: 'descending' }}
          stackTitle="doctor"
        />
      </section>
      {reviewing && <ReviewDialog open={open} access={reviewing.access} outcome={reviewing.outcome} onClose={() => setOpen(false)} onSaved={setNotice} />}
    </div>
  );
}
