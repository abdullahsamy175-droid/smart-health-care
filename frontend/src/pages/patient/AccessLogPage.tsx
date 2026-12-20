import { useQuery } from '@apollo/client/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PATIENT_SHARING_PAGES } from '../../app/navigation';
import { PageHeader } from '../../app/PageHeader';
import { PageError, PageLoading } from '../../app/PageStatus';
import { SectionNav } from '../../app/SectionNav';
import type { MyAccessLogQuery as AccessLogResult } from '../../gql/graphql';
import { formatDate, formatDateTime } from '../../lib/format';
import { MyAccessLogQuery } from '../../patient/documents';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { DataTable, type Column } from '../../ui/Table';

type Entry = AccessLogResult['myAccessLog'][number];
const PAGE = 50;
const KNOWN_ACTIONS = ['read', 'create', 'update', 'delete', 'dispense', 'break_glass', 'emergency_access'];
const KNOWN_BASES = ['consent', 'break_glass', 'prescription_code', 'emergency_card'];

/** Everyone else who opened or added to my record, newest first, and why they could. */
export function AccessLogPage() {
  const { t } = useTranslation();
  const [limit, setLimit] = useState(PAGE);
  const { data, loading, error, refetch } = useQuery(MyAccessLogQuery, { variables: { limit, offset: 0 } });
  const entries = data?.myAccessLog ?? [];
  const emergencies = entries.filter((e) => e.action === 'break_glass');

  const section = (e: Entry) => (e.section ? t(`sections.${e.section}` as 'sections.labs').toLowerCase() : t('accessLog.anySection'));
  // Opening the emergency card (a QR scan) needs no sign-in, so the person is usually unknown.
  const isCard = (e: Entry) => e.entityType === 'emergency_card';
  const what = (e: Entry) => isCard(e) ? t('accessLog.cardOpened') : t(`accessLog.action.${KNOWN_ACTIONS.includes(e.action) ? e.action : 'other'}` as 'accessLog.action.read', { section: section(e) });
  const why = (e: Entry) => {
    // A pharmacist dispensing acts on the prescription code the patient showed.
    const basis = e.basis ?? (e.action === 'dispense' ? 'prescription_code' : isCard(e) ? 'emergency_card' : null);
    return basis && KNOWN_BASES.includes(basis) ? t(`accessLog.basis.${basis}` as 'accessLog.basis.consent') : t('accessLog.basis.none');
  };

  const columns: Column<Entry>[] = [
    { key: 'when', header: t('accessLog.columns.when'), cell: (e) => formatDateTime(e.occurredAt), nowrap: true },
    {
      key: 'who',
      header: t('accessLog.columns.who'),
      cell: (e) => (
        <>
          <span className="font-medium">{e.actorName ?? (isCard(e) ? t('accessLog.cardScanner') : t('accessLog.unknownPerson'))}</span>
          {e.actorRole && <span className="block text-sm text-ink-muted">{t(`roles.${e.actorRole}`)}</span>}
        </>
      ),
    },
    { key: 'what', header: t('accessLog.columns.what'), cell: what },
    {
      key: 'why',
      header: t('accessLog.columns.why'),
      cell: (e) => (e.basis === 'break_glass' || e.action === 'break_glass' ? <Badge tone="critical">{t('accessLog.basis.break_glass')}</Badge> : why(e)),
    },
  ];

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <SectionNav label={t('nav.sharingPages')} pages={PATIENT_SHARING_PAGES} />
      <PageHeader title={t('accessLog.title')} description={t('accessLog.intro')} />
      {loading && !data ? (
        <PageLoading />
      ) : error && !data ? (
        <PageError error={error} onRetry={() => void refetch()} />
      ) : (
        <>
          {emergencies.map((e) => (
            <Alert key={e.id} tone="warning" title={t('accessLog.emergencyTitle', { name: e.actorName ?? t('accessLog.unknownPerson'), date: formatDate(e.occurredAt) })}>
              {t('accessLog.emergencyBody')}
            </Alert>
          ))}
          <div className="rounded-lg border border-line bg-surface p-5">
            <DataTable caption={t('accessLog.caption')} captionHidden columns={columns} rows={entries} rowKey={(e) => e.id} emptyMessage={t('accessLog.empty')} stackTitle="who" />
            {entries.length === limit && (
              <div className="mt-4">
                <Button variant="secondary" loading={loading} onClick={() => setLimit((l) => l + PAGE)}>
                  {t('common.showMore')}
                </Button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
