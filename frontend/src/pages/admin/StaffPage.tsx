import { useQuery } from '@apollo/client/react';
import { ShieldAlert, UserPlus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StaffAccountsQuery, PendingReviewsQuery } from '../../admin/documents';
import { roleDetailOf, STATUS_TONE, workplaceOf, type Staff } from '../../admin/staff';
import { PageHeader } from '../../app/PageHeader';
import { PageError } from '../../app/PageStatus';
import { useArrivalNotice } from '../../app/useArrivalNotice';
import type { AccountStatus, StaffRole } from '../../gql/graphql';
import { formatDate } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button, ButtonLink } from '../../ui/Button';
import { SelectField, TextField } from '../../ui/Field';
import { DataTable, type Column } from '../../ui/Table';
import { ManageStaffDialog } from './ManageStaffDialog';

const ROLES: StaffRole[] = ['doctor', 'hospital_staff', 'pharmacist', 'admin'];
const STATUSES: AccountStatus[] = ['pending_verification', 'active', 'suspended', 'deactivated'];

/** The admin's home: every staff account, its workplace and status, and a way to invite more. */
export function StaffPage() {
  const { t } = useTranslation();
  const [notice] = useArrivalNotice();
  const { data, loading, error, refetch } = useQuery(StaffAccountsQuery, { fetchPolicy: 'cache-and-network' });
  const pending = useQuery(PendingReviewsQuery, { fetchPolicy: 'cache-and-network' }).data?.breakGlassAccesses.length ?? 0;
  const [search, setSearch] = useState('');
  const [role, setRole] = useState<StaffRole | ''>('');
  const [status, setStatus] = useState<AccountStatus | ''>('');
  const [managing, setManaging] = useState<string>();
  const [open, setOpen] = useState(false);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.staffAccounts ?? []).filter(
      (s) => (!role || s.role === role) && (!status || s.status === status) && (!q || s.fullName.toLowerCase().includes(q) || s.email.includes(q)),
    );
  }, [data, search, role, status]);
  const selected = data?.staffAccounts.find((s) => s.id === managing);

  const columns: Column<Staff>[] = [
    {
      key: 'name',
      header: t('admin.staff.columns.name'),
      cell: (s) => (
        <>
          <span className="font-medium text-ink">{s.fullName}</span>
          <span className="block text-sm text-ink-muted" dir="ltr">
            {s.email}
          </span>
        </>
      ),
      sortValue: (s) => s.fullName,
    },
    { key: 'role', header: t('admin.staff.columns.role'), cell: (s) => t(`roles.${s.role}`), sortValue: (s) => t(`roles.${s.role}`) },
    {
      key: 'workplace',
      header: t('admin.staff.columns.workplace'),
      cell: (s) => (
        <>
          {workplaceOf(s, t)}
          {roleDetailOf(s) && <span className="block text-sm text-ink-muted">{roleDetailOf(s)}</span>}
        </>
      ),
    },
    {
      key: 'status',
      header: t('admin.staff.columns.status'),
      cell: (s) => <Badge tone={STATUS_TONE[s.status]}>{t(`admin.status.${s.status}`)}</Badge>,
      sortValue: (s) => STATUSES.indexOf(s.status),
    },
    {
      key: 'lastSignIn',
      header: t('admin.staff.columns.lastSignIn'),
      cell: (s) => (s.lastLoginAt ? formatDate(s.lastLoginAt) : <span className="text-ink-muted">{t('admin.staff.never')}</span>),
      sortValue: (s) => s.lastLoginAt ?? '',
      nowrap: true,
    },
    {
      key: 'action',
      header: t('admin.staff.columns.action'),
      cell: (s) => (
        <Button size="sm" variant="secondary" onClick={() => {
            setManaging(s.id);
            setOpen(true);
          }} aria-label={t('admin.staff.manageFor', { name: s.fullName })}>
          {t('admin.staff.manage')}
        </Button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('admin.staff.title')}
        description={t('admin.staff.intro')}
        actions={
          <ButtonLink to="/admin/invite" icon={UserPlus}>
            {t('admin.staff.invite')}
          </ButtonLink>
        }
      />
      {notice && <Alert tone="success" title={notice} announce />}
      {pending > 0 && (
        <Alert
          tone="warning"
          title={t('admin.staff.reviewsWaiting', { count: pending })}
          action={
            <ButtonLink to="/admin/emergency" size="sm" variant="secondary" icon={ShieldAlert}>
              {t('admin.staff.review')}
            </ButtonLink>
          }
        >
          {t('admin.staff.reviewsWaitingBody')}
        </Alert>
      )}
      <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <TextField type="search" label={t('admin.staff.search')} value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" />
        <SelectField label={t('admin.staff.role')} value={role} onChange={(e) => setRole(e.target.value as StaffRole | '')}>
          <option value="">{t('admin.staff.anyRole')}</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {t(`roles.${r}`)}
            </option>
          ))}
        </SelectField>
        <SelectField label={t('admin.staff.statusFilter')} value={status} onChange={(e) => setStatus(e.target.value as AccountStatus | '')}>
          <option value="">{t('admin.staff.anyStatus')}</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`admin.status.${s}`)}
            </option>
          ))}
        </SelectField>
      </div>
      {error && !data ? (
        <PageError error={error} onRetry={() => void refetch()} />
      ) : (
        <DataTable
          caption={t('admin.staff.caption')}
          captionHidden
          columns={columns}
          rows={rows}
          rowKey={(s) => s.id}
          loading={loading && !data}
          emptyMessage={t('admin.staff.empty')}
          initialSort={{ key: 'name', direction: 'ascending' }}
        />
      )}
      {selected && <ManageStaffDialog open={open} staff={selected} onClose={() => setOpen(false)} />}
    </div>
  );
}
