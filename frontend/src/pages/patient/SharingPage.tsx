import { useMutation, useQuery } from '@apollo/client/react';
import { Building2, Pencil, Pill, Share2, Stethoscope, UserX } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PATIENT_SHARING_PAGES } from '../../app/navigation';
import { PageHeader } from '../../app/PageHeader';
import { PageError, PageLoading } from '../../app/PageStatus';
import { SectionNav } from '../../app/SectionNav';
import type { ConsentFieldsFragment, GranteeType } from '../../gql/graphql';
import { readError } from '../../lib/errors';
import { formatDate } from '../../lib/format';
import { MyConsentsQuery, RevokeConsentMutation } from '../../patient/documents';
import { inOrder } from '../../patient/sections';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { ShareDialog, type ShareDialogMode } from './ShareDialog';

const TYPE_ICON: Record<GranteeType, typeof Stethoscope> = { doctor: Stethoscope, hospital: Building2, pharmacy: Pill };

/**
 * A closed consent that another consent for the same recipient replaced at the same moment was
 * changed, not stopped (changeConsent closes the old one and opens the new one together).
 */
function wasReplaced(c: ConsentFieldsFragment, all: ConsentFieldsFragment[]) {
  if (!c.revokedAt) return false;
  const closed = Date.parse(c.revokedAt);
  return all.some((o) => o.id !== c.id && o.granteeId === c.granteeId && Math.abs(Date.parse(o.grantedAt) - closed) < 5_000);
}

/** Who can see which parts of my record: share, change, stop, and the history. */
export function SharingPage() {
  const { t } = useTranslation();
  const { data, loading, error, refetch } = useQuery(MyConsentsQuery);
  const [dialog, setDialog] = useState<ShareDialogMode | null>(null);
  const [stopping, setStopping] = useState<ConsentFieldsFragment | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [stopFailure, setStopFailure] = useState<string | null>(null);
  const [revoke, revoking] = useMutation(RevokeConsentMutation, { refetchQueries: [{ query: MyConsentsQuery }], awaitRefetchQueries: true });

  const all = data?.myConsents ?? [];
  const active = all.filter((c) => c.status === 'active');
  const past = all.filter((c) => c.status !== 'active');

  const stop = async () => {
    if (!stopping) return;
    setStopFailure(null);
    try {
      await revoke({ variables: { id: stopping.id } });
      setMessage(t('sharing.stopped', { name: stopping.granteeName }));
      setStopping(null);
    } catch (e) {
      const info = readError(e);
      setStopFailure(info.code === 'NETWORK' ? t('auth.errors.network') : info.message);
    }
  };

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <SectionNav label={t('nav.sharingPages')} pages={PATIENT_SHARING_PAGES} />
      <PageHeader
        title={t('sharing.title')}
        description={t('sharing.intro')}
        actions={
          <Button icon={Share2} onClick={() => setDialog({ kind: 'new' })}>
            {t('sharing.share')}
          </Button>
        }
      />
      {message && <Alert tone="success" title={message} announce />}

      {loading && !data ? (
        <PageLoading />
      ) : error && !data ? (
        <PageError error={error} onRetry={() => void refetch()} />
      ) : (
        <>
          <section aria-labelledby="shared-now" className="flex flex-col gap-3">
            <h2 id="shared-now" className="text-lg font-semibold">
              {t('sharing.activeHeading')}
            </h2>
            {active.length === 0 ? (
              <p className="rounded-lg border border-dashed border-line-strong bg-surface p-5 text-ink-muted">{t('sharing.noneActive')}</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {active.map((c) => (
                  <ConsentCard key={c.id} consent={c} onChange={() => setDialog({ kind: 'change', consent: c })} onStop={() => setStopping(c)} />
                ))}
              </ul>
            )}
          </section>

          {past.length > 0 && (
            <section aria-labelledby="shared-past" className="flex flex-col gap-2">
              <h2 id="shared-past" className="text-lg font-semibold">
                {t('sharing.pastHeading')}
              </h2>
              <p className="text-sm text-ink-muted">{t('sharing.pastIntro')}</p>
              <ul className="mt-1 divide-y divide-line rounded-lg border border-line bg-surface">
                {past.map((c) => {
                  const replaced = wasReplaced(c, all);
                  const ended = c.revokedAt ?? c.expiresAt!;
                  return (
                    <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3">
                      <div className="min-w-0">
                        <span className="font-medium">{c.granteeName}</span>
                        <span className="text-sm text-ink-muted"> · {inOrder(c.scopes).map((s) => t(`sections.${s}`)).join(', ')}</span>
                      </div>
                      <span className="text-sm text-ink-muted">
                        {formatDate(c.grantedAt)} – {formatDate(ended)}{' '}
                        <Badge tone="neutral">{t(`sharing.status.${replaced ? 'replaced' : (c.status as 'revoked' | 'expired')}`)}</Badge>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}

      <ShareDialog mode={dialog} onClose={() => setDialog(null)} activeGranteeIds={active.map((c) => c.granteeId)} onDone={setMessage} />

      <Dialog
        open={stopping !== null}
        onClose={() => {
          setStopping(null);
          setStopFailure(null);
        }}
        title={stopping ? t('sharing.stopTitle', { name: stopping.granteeName }) : ''}
        description={stopping ? t('sharing.stopBody', { name: stopping.granteeName }) : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setStopping(null)}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" icon={UserX} loading={revoking.loading} onClick={() => void stop()}>
              {t('sharing.stop')}
            </Button>
          </>
        }
      >
        {stopFailure && <Alert tone="critical" title={t('common.saveFailed')} announce>{stopFailure}</Alert>}
      </Dialog>
    </div>
  );
}

function ConsentCard({ consent: c, onChange, onStop }: { consent: ConsentFieldsFragment; onChange: () => void; onStop: () => void }) {
  const { t } = useTranslation();
  const Icon = TYPE_ICON[c.granteeType];
  const headingId = `consent-${c.id}`;
  return (
    <li aria-labelledby={headingId} className="rounded-lg border border-line bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-id-50 text-id-800">
            <Icon aria-hidden className="size-5" />
          </span>
          <div className="min-w-0">
            <h3 id={headingId} className="font-semibold">
              {c.granteeName}
            </h3>
            <p className="text-sm text-ink-muted">
              {t(`sharing.granteeType.${c.granteeType}`)}
              {c.granteeType === 'hospital' && <> · {t('sharing.hospitalCovers')}</>}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" icon={Pencil} onClick={onChange} aria-label={t('sharing.changeNamed', { name: c.granteeName })}>
            {t('sharing.change')}
          </Button>
          <Button size="sm" variant="secondary" icon={UserX} onClick={onStop} aria-label={t('sharing.stopNamed', { name: c.granteeName })}>
            {t('sharing.stop')}
          </Button>
        </div>
      </div>
      <div className="mt-4">
        <p className="text-sm text-ink-muted">{t('sharing.canSee')}</p>
        <ul className="mt-1.5 flex flex-wrap gap-2">
          {inOrder(c.scopes).map((s) => (
            <li key={s}>
              <Badge tone="id">{t(`sections.${s}`)}</Badge>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-4 text-sm text-ink-muted">
        {t('sharing.sharedSince', { date: formatDate(c.grantedAt) })} · {c.expiresAt ? t('sharing.until', { date: formatDate(c.expiresAt) }) : t('sharing.noEnd')}
      </p>
      {!c.grantedByPatient && <p className="mt-1 text-sm text-ink-muted">{t('sharing.recordedForYou')}</p>}
    </li>
  );
}
