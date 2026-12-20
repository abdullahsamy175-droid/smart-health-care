import { useMutation, useQuery } from '@apollo/client/react';
import { FolderOpen, UserPlus } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { PageHeader } from '../../app/PageHeader';
import { nationalIdInfo, normalizePhone, phoneProblem } from '../../auth/validation';
import { BLOOD_TYPES, type BloodType } from '../../hospital/bloodTypes';
import { RegisterAtIntakeMutation } from '../../hospital/documents';
import { useMyHospital } from '../../hospital/useMyHospital';
import { readError } from '../../lib/errors';
import { formatDate } from '../../lib/format';
import { SharedWithMeQuery } from '../../record/documents';
import { PatientFinder, type Lookup } from '../../record/PatientFinder';
import { ClinicGlance } from '../clinic/ClinicGlance';
import { useSectionList } from '../../record/useSectionList';
import { Alert } from '../../ui/Alert';
import { Button, ButtonLink } from '../../ui/Button';
import { CheckboxField, SelectField, TextField } from '../../ui/Field';
import { ageOn } from '../../ui/IdentityBand';

/**
 * The hospital desk's home: find the patient by the National ID on their card; open their
 * record if they share it with this hospital, or register them if no one is registered yet.
 */
export function IntakePage() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const fromBar = (location.state as { nationalId?: string } | null)?.nationalId;
  const hospital = useMyHospital();
  // The National ID to register, once a search found no one. Kept outside the announced result.
  const [toRegister, setToRegister] = useState<string | null>(null);
  const shared = useQuery(SharedWithMeQuery, { fetchPolicy: 'cache-and-network' });

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t('hospital.intake.title')} description={t('hospital.intake.intro')} />
      <ClinicGlance
        sharingCount={shared.error && !shared.data ? 0 : shared.data?.patientsSharedWithMe.length}
        sharingLabel={t('glance.sharingHospital')}
        sharingTo="/hospital/patients"
        appointmentsPath="/hospital/appointments"
      />

      <section aria-labelledby="find-heading" className="rounded-lg border border-line bg-surface p-5">
        <h2 id="find-heading" className="mb-4 text-lg font-semibold">
          {t('hospital.intake.findHeading')}
        </h2>
        <PatientFinder
          key={location.key}
          headingId="find-heading"
          submitLabel={t('hospital.intake.find')}
          initialNationalId={fromBar}
          onResult={(lookup, nationalId) => setToRegister(lookup && !lookup.found ? nationalId : null)}
        >
          {(lookup) => <IntakeLookup lookup={lookup} hospital={hospital.name} />}
        </PatientFinder>
      </section>

      {toRegister && (
        <RegisterForm
          key={toRegister}
          nationalId={toRegister}
          hospital={hospital.name}
          onRegistered={(patientId, name) => navigate(`/hospital/patients/${patientId}`, { state: { notice: t('hospital.register.done', { name }) } })}
        />
      )}
    </div>
  );
}

function IntakeLookup({ lookup, hospital }: { lookup: Lookup; hospital: string }) {
  const { t } = useTranslation();
  const sectionList = useSectionList();
  if (!lookup.found || !lookup.patientId) {
    return (
      <Alert tone="info" title={t('hospital.intake.notFoundTitle')}>
        {t('hospital.intake.notFoundBody')}
      </Alert>
    );
  }
  if (lookup.accessibleSections.length === 0) {
    return (
      <Alert tone="warning" title={t('hospital.intake.noAccessTitle', { hospital })}>
        {lookup.hasAccount ? t('hospital.intake.noAccessBody', { hospital }) : t('hospital.intake.noAccessNoAccount', { hospital })}
      </Alert>
    );
  }
  const d = lookup.demographics;
  const name = d ? `${d.firstName} ${d.lastName}` : t('hospital.nameHidden');
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-id-200 bg-id-50 px-4 py-3">
      <div className="min-w-0">
        <p className="text-lg font-semibold">{name}</p>
        {d && (
          <p className="text-sm text-ink-muted">
            {t('patient.age', { count: ageOn(d.dateOfBirth) })} · {t(`sex.${d.gender === 'female' ? 'female' : 'male'}`)} · {t('nid.maskedSummary', { last4: d.nationalIdMasked.slice(-4) })}
          </p>
        )}
        <p className="mt-1 text-sm">{t('hospital.intake.canSee', { sections: sectionList(lookup.accessibleSections) })}</p>
      </div>
      <ButtonLink icon={FolderOpen} to={`/hospital/patients/${lookup.patientId}`} aria-label={t('hospital.openRecordOf', { name })}>
        {t('hospital.openRecord')}
      </ButtonLink>
    </div>
  );
}

const EMPTY = { firstName: '', lastName: '', phone: '', bloodType: 'unknown' as BloodType, governorate: '', address: '', contactName: '', contactPhone: '', contactRelation: '' };
type Form = typeof EMPTY;
type Field = keyof Form | 'consent';

/** Registering someone at the desk: what the card says, what they tell you, and their agreement. */
function RegisterForm({ nationalId, hospital, onRegistered }: { nationalId: string; hospital: string; onRegistered: (patientId: string, name: string) => void }) {
  const { t } = useTranslation();
  const info = nationalIdInfo(nationalId);
  const [form, setForm] = useState<Form>(EMPTY);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [failure, setFailure] = useState<string>();
  const refs = useRef<Partial<Record<Field, HTMLInputElement | null>>>({});
  const [register, { loading }] = useMutation(RegisterAtIntakeMutation);

  const set = (key: keyof Form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const ref = (key: Field) => (el: HTMLInputElement | null) => {
    refs.current[key] = el;
  };
  const showErrors = (found: Partial<Record<Field, string>>) => {
    setErrors(found);
    const first = (['firstName', 'lastName', 'phone', 'governorate', 'address', 'contactName', 'contactPhone', 'contactRelation', 'consent'] as Field[]).find((k) => found[k]);
    if (first) refs.current[first]?.focus();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFailure(undefined);
    const found: Partial<Record<Field, string>> = {};
    if (!form.firstName.trim()) found.firstName = t('hospital.register.firstNameMissing');
    if (!form.lastName.trim()) found.lastName = t('hospital.register.lastNameMissing');
    if (phoneProblem(form.phone)) found.phone = t('auth.errors.phoneInvalid');
    if (phoneProblem(form.contactPhone)) found.contactPhone = t('auth.errors.phoneInvalid');
    if (!consent) found.consent = t('hospital.register.consentMissing');
    if (Object.keys(found).length) return showErrors(found);
    setErrors({});
    const text = (v: string) => v.trim() || null;
    try {
      const res = await register({
        variables: {
          input: {
            nationalId,
            firstName: form.firstName.trim(),
            lastName: form.lastName.trim(),
            phone: form.phone ? normalizePhone(form.phone) : null,
            bloodType: form.bloodType,
            governorate: text(form.governorate),
            address: text(form.address),
            emergencyContactName: text(form.contactName),
            emergencyContactPhone: form.contactPhone ? normalizePhone(form.contactPhone) : null,
            emergencyContactRelation: text(form.contactRelation),
            consentAttested: true,
          },
        },
      });
      const p = res.data!.registerPatientAtIntake;
      onRegistered(p.patientId, `${p.firstName} ${p.lastName}`);
    } catch (err) {
      const problem = readError(err);
      const field = ({ emergencyContactName: 'contactName', emergencyContactPhone: 'contactPhone', emergencyContactRelation: 'contactRelation', consentAttested: 'consent' } as Record<string, Field>)[problem.field ?? ''] ?? (problem.field as Field | undefined);
      if (field && field in refs.current) showErrors({ [field]: problem.message });
      else setFailure(problem.code === 'NETWORK' ? t('auth.errors.network') : problem.message);
    }
  };

  return (
    <section aria-labelledby="register-heading" className="rounded-lg border border-line bg-surface p-5">
      <h2 id="register-heading" className="text-lg font-semibold">
        {t('hospital.register.heading')}
      </h2>
      <p className="mt-1 text-ink-muted">{t('hospital.register.intro')}</p>
      <form noValidate onSubmit={submit} className="mt-5 flex max-w-3xl flex-col gap-6">
        {failure && (
          <Alert tone="critical" title={t('hospital.register.failed')} announce>
            {failure}
          </Alert>
        )}
        <dl className="grid gap-x-8 gap-y-2 rounded-md bg-ground px-4 py-3 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-ink-muted">{t('nid.label')}</dt>
            <dd className="tabular font-medium" dir="ltr">
              {nationalId}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-ink-muted">{t('hospital.register.born')}</dt>
            <dd className="font-medium">{formatDate(info.birthDate)}</dd>
          </div>
          <div>
            <dt className="text-sm text-ink-muted">{t('hospital.register.sex')}</dt>
            <dd className="font-medium">{t(`sex.${info.gender}`)}</dd>
          </div>
        </dl>
        <p className="-mt-3 text-sm text-ink-muted">{t('hospital.register.fromNid')}</p>

        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="sr-only">{t('hospital.register.personHeading')}</legend>
          <TextField ref={ref('firstName')} label={t('hospital.register.firstName')} value={form.firstName} onChange={set('firstName')} error={errors.firstName} autoComplete="off" maxLength={100} />
          <TextField ref={ref('lastName')} label={t('hospital.register.lastName')} value={form.lastName} onChange={set('lastName')} error={errors.lastName} autoComplete="off" maxLength={100} />
          <TextField ref={ref('phone')} type="tel" label={t('hospital.register.phone')} optional value={form.phone} onChange={set('phone')} error={errors.phone} inputMode="tel" dir="ltr" inputClassName="text-start" autoComplete="off" maxLength={20} />
          <SelectField label={t('hospital.register.bloodType')} value={form.bloodType} onChange={(e) => setForm((f) => ({ ...f, bloodType: e.target.value as BloodType }))}>
            {BLOOD_TYPES.map((b) => (
              <option key={b} value={b}>
                {b === 'unknown' ? t('hospital.register.bloodUnknown') : b}
              </option>
            ))}
          </SelectField>
          <TextField ref={ref('governorate')} label={t('hospital.register.governorate')} optional value={form.governorate} onChange={set('governorate')} error={errors.governorate} autoComplete="off" maxLength={100} />
          <TextField ref={ref('address')} label={t('hospital.register.address')} optional value={form.address} onChange={set('address')} error={errors.address} autoComplete="off" maxLength={500} />
        </fieldset>

        <fieldset className="flex flex-col gap-4">
          <legend className="mb-3 font-semibold">{t('hospital.register.contactHeading')}</legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField ref={ref('contactName')} label={t('hospital.register.contactName')} optional value={form.contactName} onChange={set('contactName')} error={errors.contactName} autoComplete="off" maxLength={200} />
            <TextField ref={ref('contactPhone')} type="tel" label={t('hospital.register.contactPhone')} optional value={form.contactPhone} onChange={set('contactPhone')} error={errors.contactPhone} inputMode="tel" dir="ltr" inputClassName="text-start" autoComplete="off" maxLength={20} />
            <TextField ref={ref('contactRelation')} label={t('hospital.register.contactRelation')} optional value={form.contactRelation} onChange={set('contactRelation')} error={errors.contactRelation} autoComplete="off" maxLength={50} />
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-3 rounded-md border border-id-200 bg-id-50 p-4">
          <legend className="sr-only">{t('hospital.register.consentHeading')}</legend>
          <p className="font-semibold" aria-hidden>
            {t('hospital.register.consentHeading')}
          </p>
          <p>{t('hospital.register.consentBody', { hospital })}</p>
          <CheckboxField ref={ref('consent')} label={t('hospital.register.consentCheck', { hospital })} checked={consent} onChange={(e) => setConsent(e.target.checked)} error={errors.consent} />
        </fieldset>

        <div>
          <Button type="submit" icon={UserPlus} loading={loading}>
            {t('hospital.register.submit')}
          </Button>
        </div>
      </form>
    </section>
  );
}
