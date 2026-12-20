import { useQuery } from '@apollo/client/react';
import { Building2, Plus, Store } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FacilitiesQuery } from '../../admin/documents';
import { PageHeader } from '../../app/PageHeader';
import { PageError } from '../../app/PageStatus';
import type { FacilitiesQuery as FacilitiesResult } from '../../gql/graphql';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { DataTable, type Column } from '../../ui/Table';
import { Tabs } from '../../ui/Tabs';
import { DepartmentDialog, FacilityDialog } from './FacilityDialogs';

type Hospital = FacilitiesResult['hospitals'][number];
type Pharmacy = FacilitiesResult['pharmacies'][number];

function NameCell({ name, license }: { name: string; license: string }) {
  const { t } = useTranslation();
  return (
    <>
      <span className="font-medium text-ink">{name}</span>
      <span className="block text-sm text-ink-muted tabular-nums">{t('admin.facilities.license', { number: license })}</span>
    </>
  );
}

function Contact({ phone, email }: { phone: string | null; email?: string | null }) {
  if (!phone && !email) return <span className="text-ink-muted">—</span>;
  return (
    <span dir="ltr" className="block text-start">
      {phone}
      {email && <span className="block text-sm text-ink-muted">{email}</span>}
    </span>
  );
}

/** The directory staff work in and patients share with: hospitals (with departments) and pharmacies. */
export function FacilitiesPage() {
  const { t } = useTranslation();
  const { data, loading, error, refetch } = useQuery(FacilitiesQuery, { fetchPolicy: 'cache-and-network' });
  const [tab, setTab] = useState('hospitals');
  const [adding, setAdding] = useState<'hospital' | 'pharmacy'>();
  const [lastKind, setLastKind] = useState<'hospital' | 'pharmacy'>('hospital');
  const [department, setDepartment] = useState<{ id: string; name: string }>();
  const [departmentOpen, setDepartmentOpen] = useState(false);
  const [notice, setNotice] = useState<string>();

  const place = (r: { city: string; governorate: string }) => (r.city === r.governorate ? r.city : `${r.city}, ${r.governorate}`);
  const location = (r: { city: string; governorate: string; address: string | null }) => (
    <>
      {place(r)}
      {r.address && <span className="block text-sm text-ink-muted">{r.address}</span>}
    </>
  );
  const hospitalColumns: Column<Hospital>[] = [
    { key: 'name', header: t('admin.facilities.columns.name'), cell: (h) => <NameCell name={h.name} license={h.licenseNumber} />, sortValue: (h) => h.name },
    { key: 'location', header: t('admin.facilities.columns.location'), cell: location, sortValue: place },
    {
      key: 'departments',
      header: t('admin.facilities.columns.departments'),
      cell: (h) => (
        <div className="flex flex-col items-start gap-2">
          {h.departments.length ? <span>{h.departments.map((d) => d.name).join(', ')}</span> : <span className="text-ink-muted">{t('admin.facilities.noDepartments')}</span>}
          <Button
            size="sm"
            variant="ghost"
            icon={Plus}
            className="-ms-2.5"
            aria-label={t('admin.facilities.addDepartmentTo', { name: h.name })}
            onClick={() => {
              setDepartment({ id: h.id, name: h.name });
              setDepartmentOpen(true);
            }}
          >
            {t('admin.facilities.addDepartment')}
          </Button>
        </div>
      ),
    },
    { key: 'contact', header: t('admin.facilities.columns.contact'), cell: (h) => <Contact phone={h.phone} email={h.email} /> },
  ];
  const pharmacyColumns: Column<Pharmacy>[] = [
    { key: 'name', header: t('admin.facilities.columns.name'), cell: (p) => <NameCell name={p.name} license={p.licenseNumber} />, sortValue: (p) => p.name },
    { key: 'location', header: t('admin.facilities.columns.location'), cell: location, sortValue: place },
    { key: 'contact', header: t('admin.facilities.columns.contact'), cell: (p) => <Contact phone={p.phone} /> },
  ];

  const open = (kind: 'hospital' | 'pharmacy') => {
    setLastKind(kind);
    setAdding(kind);
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('admin.facilities.title')}
        description={t('admin.facilities.intro')}
        actions={
          <>
            <Button icon={Building2} onClick={() => open('hospital')}>
              {t('admin.facilities.addHospital')}
            </Button>
            <Button variant="secondary" icon={Store} onClick={() => open('pharmacy')}>
              {t('admin.facilities.addPharmacy')}
            </Button>
          </>
        }
      />
      {notice && <Alert tone="success" title={notice} announce />}
      {error && !data ? (
        <PageError error={error} onRetry={() => void refetch()} />
      ) : (
        <Tabs
          label={t('admin.facilities.tabsLabel')}
          value={tab}
          onChange={setTab}
          items={[
            {
              id: 'hospitals',
              label: t('admin.facilities.hospitalsTab', { count: data?.hospitals.length ?? 0 }),
              panel: (
                <DataTable
                  caption={t('admin.facilities.hospitalsCaption')}
                  captionHidden
                  columns={hospitalColumns}
                  rows={data?.hospitals ?? []}
                  rowKey={(h) => h.id}
                  loading={loading && !data}
                  emptyMessage={t('admin.facilities.noHospitals')}
                  initialSort={{ key: 'name', direction: 'ascending' }}
                />
              ),
            },
            {
              id: 'pharmacies',
              label: t('admin.facilities.pharmaciesTab', { count: data?.pharmacies.length ?? 0 }),
              panel: (
                <DataTable
                  caption={t('admin.facilities.pharmaciesCaption')}
                  captionHidden
                  columns={pharmacyColumns}
                  rows={data?.pharmacies ?? []}
                  rowKey={(p) => p.id}
                  loading={loading && !data}
                  emptyMessage={t('admin.facilities.noPharmacies')}
                  initialSort={{ key: 'name', direction: 'ascending' }}
                />
              ),
            },
          ]}
        />
      )}
      <FacilityDialog
        open={!!adding}
        kind={adding ?? lastKind}
        onClose={() => setAdding(undefined)}
        onSaved={(message) => {
          setNotice(message);
          setTab(lastKind === 'hospital' ? 'hospitals' : 'pharmacies');
        }}
      />
      {department && <DepartmentDialog open={departmentOpen} hospital={department} onClose={() => setDepartmentOpen(false)} onSaved={setNotice} />}
    </div>
  );
}
