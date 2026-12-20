import { useMutation, useQuery } from '@apollo/client/react';
import { Printer, RefreshCw, ShieldOff } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { PATIENT_SHARING_PAGES } from '../../app/navigation';
import { PageHeader } from '../../app/PageHeader';
import { PageError, PageLoading } from '../../app/PageStatus';
import { SectionNav } from '../../app/SectionNav';
import { EmergencyInfo, type EmergencyInfoData } from '../../emergency/EmergencyInfo';
import type { EmergencyCardField, MyEmergencyCardQuery as CardResult } from '../../gql/graphql';
import { ageOn } from '../../ui/IdentityBand';
import { readError } from '../../lib/errors';
import { formatDateTime } from '../../lib/format';
import { CreateEmergencyCardMutation, MyEmergencyCardQuery, RevokeEmergencyCardMutation, UpdateEmergencyCardMutation } from '../../patient/emergency';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { CheckboxField } from '../../ui/Field';
import { QrCode } from '../../ui/QrCode';

export const CARD_FIELDS: EmergencyCardField[] = ['name_age', 'blood_type', 'allergies', 'conditions', 'emergency_contact'];
const SEVERITY_ORDER = ['life_threatening', 'severe', 'moderate', 'mild'];

/** The card as the patient's record stands now: the same view a scan gets, for the preview. */
function previewFrom(record: CardResult['myRecord'], shows: EmergencyCardField[]): EmergencyInfoData {
  const d = record.demographics;
  return {
    shows,
    firstName: d?.firstName,
    lastName: d?.lastName,
    age: d ? ageOn(d.dateOfBirth) : null,
    gender: d?.gender,
    bloodType: d?.bloodType === 'unknown' ? null : d?.bloodType, // as the scan shows it
    allergies: (record.allergies ?? [])
      .filter((a) => a.isActive)
      .sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity))
      .map((a) => ({ name: a.medicationName ?? a.allergen, severity: a.severity })),
    conditions: (record.chronicConditions ?? []).filter((c) => c.isActive).map((c) => ({ name: c.conditionName })),
    emergencyContact: d?.emergencyContact ?? null,
  };
}

/** The emergency QR card: turn it on, choose what it shows, print it, replace it, turn it off. */
export function EmergencyCardPage() {
  const { t } = useTranslation();
  const { data, loading, error, refetch } = useQuery(MyEmergencyCardQuery, { fetchPolicy: 'cache-and-network' });
  const refetchQueries = [{ query: MyEmergencyCardQuery }];
  const [create, creating] = useMutation(CreateEmergencyCardMutation, { refetchQueries, awaitRefetchQueries: true });
  const [update, updating] = useMutation(UpdateEmergencyCardMutation, { refetchQueries, awaitRefetchQueries: true });
  const [revoke, revoking] = useMutation(RevokeEmergencyCardMutation, { refetchQueries, awaitRefetchQueries: true });
  const card = data?.myEmergencyCard;
  const [chosen, setChosen] = useState<EmergencyCardField[] | null>(null);
  const shows = chosen ?? card?.shows ?? CARD_FIELDS;
  const [message, setMessage] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'replace' | 'off' | null>(null);

  const run = async (action: () => Promise<unknown>, done: string) => {
    setFailure(null);
    setMessage(null);
    try {
      await action();
      setMessage(done);
      setChosen(null);
      setConfirm(null);
    } catch (e) {
      const info = readError(e);
      setFailure(info.code === 'NETWORK' ? t('auth.errors.network') : info.message);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (shows.length === 0) return setPickError(t('emergencyCard.chooseOne'));
    setPickError(null);
    const ordered = CARD_FIELDS.filter((f) => shows.includes(f));
    if (card) void run(() => update({ variables: { shows: ordered } }), t('emergencyCard.saved'));
    else void run(() => create({ variables: { shows: ordered } }), t('emergencyCard.turnedOn'));
  };

  const toggle = (field: EmergencyCardField, on: boolean) => {
    setPickError(null);
    setChosen(CARD_FIELDS.filter((f) => (f === field ? on : shows.includes(f))));
  };

  if (loading && !data) return <PageLoading />;
  if (error && !data) return <PageError error={error} onRetry={() => void refetch()} />;
  const record = data!.myRecord;
  const preview = previewFrom(record, shows);
  const url = card ? `${window.location.origin}/emergency#${card.token}` : '';
  const changed = card && (chosen ?? card.shows).join() !== card.shows.join();

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <SectionNav label={t('nav.sharingPages')} pages={PATIENT_SHARING_PAGES} />
      <div className="print:hidden">
        <PageHeader title={t('emergencyCard.title')} description={t('emergencyCard.intro')} />
      </div>
      {message && <Alert tone="success" title={message} announce className="print:hidden" />}
      {failure && <Alert tone="critical" title={failure} announce className="print:hidden" />}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start">
        {card ? (
          <section aria-labelledby="qr-heading" className="flex flex-col items-center gap-4 rounded-lg border border-line bg-surface p-5 text-center print:border-2 print:border-ink">
            <h2 id="qr-heading" className="text-lg font-semibold text-ink">
              {t('emergencyCard.printTitle')}
            </h2>
            <QrCode value={url} label={t('emergencyCard.qrLabel')} />
            <p className="max-w-[18rem] text-sm text-ink-muted">{t('emergencyCard.printBody')}</p>
            <p className="text-sm text-ink-muted print:hidden">{card.lastUsedAt ? t('emergencyCard.lastOpened', { when: formatDateTime(card.lastUsedAt) }) : t('emergencyCard.neverOpened')}</p>
            <div className="flex flex-wrap justify-center gap-2 print:hidden">
              <Button icon={Printer} onClick={() => window.print()}>
                {t('emergencyCard.print')}
              </Button>
              <Button variant="secondary" icon={RefreshCw} onClick={() => setConfirm('replace')}>
                {t('emergencyCard.replace')}
              </Button>
              <Button variant="ghost" icon={ShieldOff} onClick={() => setConfirm('off')}>
                {t('emergencyCard.turnOff')}
              </Button>
            </div>
          </section>
        ) : (
          <section aria-labelledby="off-heading" className="rounded-lg border border-line bg-surface p-5">
            <h2 id="off-heading" className="text-lg font-semibold text-ink">
              {t('emergencyCard.offTitle')}
            </h2>
            <p className="mt-1 text-ink-muted">{t('emergencyCard.offBody')}</p>
          </section>
        )}

        <div className="flex flex-col gap-6 print:hidden">
          <form onSubmit={submit} noValidate className="rounded-lg border border-line bg-surface p-5">
            <fieldset aria-describedby="card-fields-hint">
              <legend className="text-lg font-semibold text-ink">{t('emergencyCard.choose')}</legend>
              <p id="card-fields-hint" className="mt-1 text-ink-muted">
                {t('emergencyCard.chooseHint')}
              </p>
              <div className="mt-4 flex flex-col gap-3">
                {CARD_FIELDS.map((f) => (
                  <CheckboxField key={f} label={t(`emergencyCard.field.${f}`)} checked={shows.includes(f)} onChange={(e) => toggle(f, e.target.checked)} />
                ))}
              </div>
              {pickError && (
                <p role="alert" className="mt-3 font-medium text-critical-700">
                  {pickError}
                </p>
              )}
            </fieldset>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              {card ? (
                <Button type="submit" loading={updating.loading} disabled={!changed}>
                  {t('emergencyCard.save')}
                </Button>
              ) : (
                <Button type="submit" loading={creating.loading}>
                  {t('emergencyCard.turnOn')}
                </Button>
              )}
              {card && <p className="text-sm text-ink-muted">{t('emergencyCard.notifyNote')}</p>}
            </div>
          </form>

          <section aria-labelledby="preview-heading" className="rounded-lg border border-line bg-surface p-5">
            <h2 id="preview-heading" className="mb-4 text-lg font-semibold text-ink">
              {t('emergencyCard.preview')}
            </h2>
            {shows.length ? <EmergencyInfo data={preview} headingLevel={3} /> : <p className="text-ink-muted">{t('emergencyCard.chooseOne')}</p>}
          </section>
        </div>
      </div>

      <Dialog
        open={confirm === 'replace'}
        onClose={() => setConfirm(null)}
        title={t('emergencyCard.replaceTitle')}
        description={t('emergencyCard.replaceBody')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              {t('common.cancel')}
            </Button>
            <Button loading={creating.loading} onClick={() => void run(() => create({ variables: { shows: card?.shows ?? shows } }), t('emergencyCard.replaced'))}>
              {t('emergencyCard.replace')}
            </Button>
          </>
        }
      />
      <Dialog
        open={confirm === 'off'}
        onClose={() => setConfirm(null)}
        title={t('emergencyCard.turnOffTitle')}
        description={t('emergencyCard.turnOffBody')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" loading={revoking.loading} onClick={() => void run(() => revoke(), t('emergencyCard.turnedOff'))}>
              {t('emergencyCard.turnOff')}
            </Button>
          </>
        }
      />
    </div>
  );
}
