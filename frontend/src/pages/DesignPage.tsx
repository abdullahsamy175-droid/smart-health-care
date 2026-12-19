import { CircleCheck, Pill, Share2, Undo2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AppShell, type ShellUser } from '../app/AppShell';
import type { Role } from '../app/navigation';
import { Alert } from '../ui/Alert';
import { Badge, type BadgeTone } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { SelectField, TextField } from '../ui/Field';
import { AccessSummary } from '../ui/AccessSummary';
import { IdentityBand } from '../ui/IdentityBand';
import { NationalId } from '../ui/NationalId';
import { DataTable, type Column } from '../ui/Table';
import { Tabs } from '../ui/Tabs';

/*
 * Development-only reference of every component. All people and values below are synthetic demo
 * data from the seed (docs/SEED.md); the sample labels are illustrations, not product strings.
 */
const USERS: Record<Role, ShellUser> = {
  patient: { fullName: 'Sara Ali', email: 'sara.ali@demo.test', role: 'patient' },
  doctor: { fullName: 'Dr Karim Fathy', email: 'dr.karim@demo.test', role: 'doctor' },
  pharmacist: { fullName: 'Omar Farouk', email: 'omar.pharm@demo.test', role: 'pharmacist' },
  hospital_staff: { fullName: 'Rania Desk', email: 'rania.desk@demo.test', role: 'hospital_staff' },
  admin: { fullName: 'Hana Mostafa', email: 'admin@demo.test', role: 'admin' },
};

interface Rx {
  code: string;
  medicine: string;
  dose: string;
  issued: string;
  status: { label: string; tone: BadgeTone };
}
// Sara Ali's prescriptions as the demo seed creates them (backend/src/seed/demo.ts).
const PRESCRIPTIONS: Rx[] = [
  { code: 'RX-7Q2K-4M9D-X8TP', medicine: 'Paracetamol 500 mg tablet', dose: '1 tablet every 8 hours if fever, 5 days', issued: '2026-12-10', status: { label: 'Issued', tone: 'id' } },
  { code: 'RX-3HFW-K2LA-91ZC', medicine: 'Salbutamol 100 mcg/dose inhaler', dose: '2 puffs when needed, up to 4 times a day', issued: '2026-08-21', status: { label: 'Dispensed', tone: 'success' } },
];
const RX_COLUMNS: Column<Rx>[] = [
  { key: 'code', header: 'Code', cell: (r) => <span className="font-medium">{r.code}</span>, sortValue: (r) => r.code, nowrap: true },
  { key: 'medicine', header: 'Medicine', cell: (r) => r.medicine, sortValue: (r) => r.medicine },
  { key: 'dose', header: 'Dose', cell: (r) => <span className="text-ink-muted">{r.dose}</span> },
  { key: 'issued', header: 'Issued', cell: (r) => r.issued, sortValue: (r) => r.issued, nowrap: true },
  { key: 'status', header: 'Status', cell: (r) => <Badge tone={r.status.tone}>{r.status.label}</Badge>, sortValue: (r) => r.status.label },
];

const DIAGNOSES = [{ code: 'J45.40', name: 'Moderate persistent asthma', status: 'Confirmed', since: '2026-08-21', by: 'Dr Amal Hassan' }];
type Dx = (typeof DIAGNOSES)[number];
const DX_COLUMNS: Column<Dx>[] = [
  { key: 'name', header: 'Diagnosis', cell: (d) => d.name },
  { key: 'code', header: 'ICD-10', cell: (d) => d.code, nowrap: true },
  { key: 'status', header: 'Status', cell: (d) => <Badge tone="id">{d.status}</Badge> },
  { key: 'since', header: 'Since', cell: (d) => d.since, nowrap: true },
  { key: 'by', header: 'Recorded by', cell: (d) => d.by },
];

/** Dr Karim Fathy's consent from Sara (seed): no end date; visits, lab results and files not included. */
const NOT_SHARED = ['Visits', 'Lab results', 'Files'];

const SWATCHES = [
  ['id-950', 'id-900', 'id-800', 'id-700', 'id-200', 'id-100', 'id-50', 'focus'],
  ['ink', 'ink-muted', 'ink-faint', 'control-line', 'line-strong', 'line', 'ground', 'surface'],
  ['critical-700', 'critical-50', 'warning-700', 'warning-50', 'success-900', 'success-50', 'info-900', 'info-50'],
];

export function DesignPage() {
  const { t } = useTranslation();
  const [role, setRole] = useState<Role>('doctor');
  const [dir, setDir] = useState<'ltr' | 'rtl'>('ltr');
  const [tab, setTab] = useState('summary');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [revoked, setRevoked] = useState(false);

  // Preview right-to-left on the whole page, and put it back when leaving.
  useEffect(() => {
    const html = document.documentElement;
    const before = html.dir;
    html.dir = dir;
    return () => {
      html.dir = before;
    };
  }, [dir]);

  return (
    <AppShell user={USERS[role]} onSignOut={() => undefined} search={<SearchPreview />}>
      <div className="flex flex-col gap-12">
        <header className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <h1 className="text-2xl font-semibold tracking-[-0.015em]">{t('design.title')}</h1>
            <p className="mt-1 text-ink-muted">{t('design.intro')}</p>
          </div>
          <div className="flex flex-wrap gap-4">
            <SelectField label={t('design.previewRole')} value={role} onChange={(e) => setRole(e.target.value as Role)} className="w-56">
              {(Object.keys(USERS) as Role[]).map((r) => (
                <option key={r} value={r}>
                  {t(`roles.${r}`)}
                </option>
              ))}
            </SelectField>
            <SelectField label={t('design.direction')} value={dir} onChange={(e) => setDir(e.target.value as 'ltr' | 'rtl')} className="w-64">
              <option value="ltr">{t('design.ltr')}</option>
              <option value="rtl">{t('design.rtl')}</option>
            </SelectField>
          </div>
        </header>

        <Section title={t('design.identity')}>
          <IdentityBand
            firstName="Sara"
            lastName="Ali"
            dateOfBirth="1990-03-14"
            gender="female"
            bloodType="O+"
            residence="Cairo"
            nationalId="**********0127"
            headingLevel="h3"
            access={<AccessSummary patientName="Sara Ali" until={null} notShared={NOT_SHARED} />}
            criticalFacts={
              <>
                <Alert tone="critical" title="Severe allergy: Amoxicillin">
                  Hives and lip swelling (2019)
                </Alert>
                <Alert tone="warning" title="Chronic: Moderate persistent asthma">
                  J45.40, since Aug 2026
                </Alert>
                <div>
                  <Badge>Mild allergy: house dust mite</Badge>
                </div>
              </>
            }
          />
          <div className="mt-6 rounded-lg border border-line bg-surface p-5">
            <Tabs
              label="Sara Ali’s record"
              value={tab}
              onChange={setTab}
              items={[
                { id: 'summary', label: 'Summary', panel: <DataTable caption="Diagnoses" rows={DIAGNOSES} rowKey={(d) => d.code} columns={DX_COLUMNS} /> },
                { id: 'prescriptions', label: 'Prescriptions', panel: <DataTable caption="Prescriptions" captionHidden rows={PRESCRIPTIONS} rowKey={(r) => r.code} columns={RX_COLUMNS} stackTitle="medicine" /> },
                ...NOT_SHARED.map((section) => ({
                  id: section,
                  label: section,
                  locked: true,
                  panel: (
                    <Alert tone="info" title={t('tabs.notSharedTitle', { section })}>
                      {t('tabs.notSharedBody', { patient: 'Sara Ali' })}
                    </Alert>
                  ),
                })),
              ]}
            />
          </div>
          <div className="mt-6 rounded-lg border border-line bg-surface p-5">
            <h3 className="text-base font-semibold">{t('design.nidFullTitle')}</h3>
            <p className="mt-1 max-w-[68ch] text-[0.9375rem] text-ink-muted">{t('design.nidFullBody')}</p>
            <NationalId className="mt-4" value="29003140190127" />
          </div>
        </Section>

        <Section title={t('design.colours')}>
          <div className="flex flex-col gap-3">
            {SWATCHES.map((row, i) => (
              <ul key={i} className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
                {row.map((name) => (
                  <li key={name} className="overflow-hidden rounded-md border border-line bg-surface">
                    <div className="h-12" style={{ background: `var(--color-${name})` }} />
                    <p className="px-2 py-1.5 text-[0.8125rem] font-medium">{name}</p>
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </Section>

        <Section title={t('design.type')}>
          <div className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-5">
            <p className="text-[1.75rem] font-semibold leading-tight tracking-[-0.015em]">Patient name · 28 semibold</p>
            <p className="text-2xl font-semibold tracking-[-0.015em]">Page title · 24 semibold</p>
            <p className="text-lg font-semibold">Dialog title · 18 semibold</p>
            <p className="text-base font-semibold">Section heading · 16 semibold</p>
            <p className="max-w-[68ch] text-base">Body · 16 regular. Patients read on phones, so body text never drops below 16px, and inputs stay at 16px so phones don’t zoom when typing.</p>
            <p className="text-[0.9375rem]">Dense body · 15 regular, for tables and staff screens</p>
            <p className="text-[0.8125rem] text-ink-muted">Caption · 13 regular, muted</p>
            <p className="tabular text-[0.9375rem]">Tabular figures · RX-7Q2K-4M9D-X8TP · 2026-12-10 · 0123456789</p>
            <p lang="ar" dir="rtl" className="text-lg">السجل الطبي الموحد — الرقم القومي ٢٩٠٠٣١٤٠١٢٣٤٥</p>
          </div>
        </Section>

        <Section title={t('design.buttons')}>
          <div className="flex flex-wrap items-center gap-3">
            <Button icon={Pill}>Prescribe</Button>
            <Button variant="secondary" icon={Share2}>
              Share record
            </Button>
            <Button variant="ghost">View history</Button>
            <Button variant="danger" icon={Undo2}>
              Revoke access
            </Button>
            <Button loading>Saving</Button>
            <Button disabled>Dispense</Button>
            <Button size="sm" variant="secondary">
              Small
            </Button>
          </div>
        </Section>

        <Section title={t('design.fields')}>
          <div className="grid max-w-3xl gap-5 md:grid-cols-2">
            <TextField label="National ID" hint="14 digits, as printed on the card" inputMode="numeric" autoComplete="off" placeholder="2 900314 01 2345 6" />
            <TextField label="Prescription code" error="No prescription has this code. Check it with the patient." defaultValue="RX-7Q2K-4M9D-X8T" />
            <TextField label="Phone number" optional type="tel" autoComplete="tel" />
            <TextField label="Email" disabled value="sara.ali@demo.test" readOnly />
            <SelectField label="Share for">
              <option>30 days</option>
              <option>6 months</option>
              <option>Until I stop sharing</option>
            </SelectField>
          </div>
        </Section>

        <Section title={t('design.alerts')}>
          <div className="grid max-w-3xl gap-3">
            <Alert tone="critical" title="Allergy conflict: Amoxicillin">
              Sara Ali has a severe amoxicillin allergy. To prescribe anyway, give a reason; it is recorded.
            </Alert>
            <Alert tone="warning" title="Emergency access is logged">
              Sara will be told, and an administrator reviews every emergency access.
            </Alert>
            <Alert tone="success" title="Prescription dispensed" action={<Button size="sm" variant="secondary">Print receipt</Button>}>
              RX-3HFW-K2LA-91ZC, 1 of 1 items.
            </Alert>
            <Alert tone="info" title="Sharing has no end date">
              Dr Karim Fathy can see 5 sections of your record until you stop sharing.
            </Alert>
          </div>
        </Section>

        <Section title={t('design.badges')}>
          <div className="flex flex-wrap gap-2">
            <Badge tone="id">Issued</Badge>
            <Badge tone="success" icon={CircleCheck}>
              Dispensed
            </Badge>
            <Badge tone="warning">Partly dispensed</Badge>
            <Badge>Cancelled</Badge>
            <Badge tone="critical">Expired</Badge>
            <Badge tone="info">Shared, no end date</Badge>
          </div>
        </Section>

        <Section title={t('design.table')}>
          <div className="flex flex-col gap-8 rounded-lg border border-line bg-surface p-5">
            <DataTable caption="Prescriptions (sortable; stacked on phones)" rows={PRESCRIPTIONS} rowKey={(r) => r.code} columns={RX_COLUMNS} stackTitle="medicine" initialSort={{ key: 'issued', direction: 'descending' }} />
            <DataTable caption="Lab results (empty)" rows={[] as Rx[]} rowKey={(r) => r.code} columns={RX_COLUMNS.slice(0, 3)} emptyMessage="No lab results yet." />
            <DataTable caption="Visits (loading)" rows={[] as Rx[]} rowKey={(r) => r.code} columns={RX_COLUMNS.slice(0, 4)} loading />
          </div>
        </Section>

        <Section title={t('design.dialog')}>
          <div className="flex flex-wrap items-center gap-4">
            <Button variant="danger" icon={Undo2} onClick={() => setDialogOpen(true)}>
              Stop sharing with Dr Karim Fathy
            </Button>
            {revoked && (
              <Badge tone="success" icon={CircleCheck}>
                Sharing stopped
              </Badge>
            )}
          </div>
          <Dialog
            open={dialogOpen}
            onClose={() => setDialogOpen(false)}
            title="Stop sharing with Dr Karim Fathy?"
            description="He will no longer see your diagnoses, prescriptions, allergies or chronic conditions. You can share again at any time."
            footer={
              <>
                <Button variant="secondary" onClick={() => setDialogOpen(false)}>
                  {t('common.cancel')}
                </Button>
                <Button
                  variant="danger"
                  onClick={() => {
                    setRevoked(true);
                    setDialogOpen(false);
                  }}
                >
                  Stop sharing
                </Button>
              </>
            }
          />
        </Section>
      </div>
    </AppShell>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-4 text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** What the National ID search in the top bar will look like (wired up in Step 3.4). */
function SearchPreview() {
  return (
    <div className="flex h-9 items-center rounded-md border border-id-700 bg-id-950 px-3 text-[0.9375rem] text-on-bar-muted">Search by National ID</div>
  );
}
