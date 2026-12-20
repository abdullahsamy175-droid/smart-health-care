import { useMutation, useQuery } from '@apollo/client/react';
import { ScrollText, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import {
  AddDoctorToHospitalMutation,
  FacilitiesQuery,
  RemoveDoctorFromHospitalMutation,
  ResendInvitationMutation,
  SetUserStatusMutation,
} from '../../admin/documents';
import { roleDetailOf, STATUS_TONE, workplaceOf, type Staff } from '../../admin/staff';
import { getSession } from '../../auth/session';
import type { SettableAccountStatus } from '../../gql/graphql';
import { readError } from '../../lib/errors';
import { formatDate, formatDateTime } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { SelectField } from '../../ui/Field';

type Change = 'suspend' | 'deactivate' | 'cancel';
const TARGET: Record<Change, SettableAccountStatus> = { suspend: 'suspended', deactivate: 'deactivated', cancel: 'deactivated' };

/** One staff account: its details, its status (with a confirmation before locking someone out), and a doctor's hospitals. */
export function ManageStaffDialog({ open, staff, onClose }: { open: boolean; staff: Staff; onClose: () => void }) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState<Change>();
  const [message, setMessage] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [hospitalToAdd, setHospitalToAdd] = useState('');
  const refetchQueries = ['StaffAccounts'];
  const [setStatus, statusState] = useMutation(SetUserStatusMutation, { refetchQueries, awaitRefetchQueries: true });
  const [resend, resendState] = useMutation(ResendInvitationMutation);
  const [addHospital, addState] = useMutation(AddDoctorToHospitalMutation, { refetchQueries, awaitRefetchQueries: true });
  const [removeHospital, removeState] = useMutation(RemoveDoctorFromHospitalMutation, { refetchQueries, awaitRefetchQueries: true });
  const facilities = useQuery(FacilitiesQuery, { skip: !open || staff.role !== 'doctor' });
  const isMe = getSession()?.user.id === staff.id;
  // Status buttons come and go; keep keyboard focus on the account section instead of losing it.
  const heading = useRef<HTMLHeadingElement>(null);
  const confirmBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (confirming) confirmBox.current?.focus();
  }, [confirming]);

  useEffect(() => {
    if (!open) return;
    setConfirming(undefined);
    setMessage(undefined);
    setFailure(undefined);
    setHospitalToAdd('');
  }, [open, staff.id]);

  const run = async (action: () => Promise<unknown>, done: string) => {
    setFailure(undefined);
    setMessage(undefined);
    try {
      await action();
      setMessage(done);
    } catch (err) {
      const problem = readError(err);
      setFailure(problem.code === 'NETWORK' ? t('auth.errors.network') : problem.message);
    }
  };

  const changeStatus = (status: SettableAccountStatus) =>
    run(async () => {
      await setStatus({ variables: { userId: staff.id, status } });
      setConfirming(undefined);
      heading.current?.focus();
    }, t(`admin.manage.changed.${status}`, { name: staff.fullName }));

  const add = (e: FormEvent) => {
    e.preventDefault();
    const hospital = facilities.data?.hospitals.find((h) => h.id === hospitalToAdd);
    if (!hospital || !staff.doctorId) return;
    void run(async () => {
      await addHospital({ variables: { doctorId: staff.doctorId!, hospitalId: hospital.id } });
      setHospitalToAdd('');
    }, t('admin.manage.added', { hospital: hospital.name }));
  };

  const others = (facilities.data?.hospitals ?? []).filter((h) => !staff.hospitals.some((mine) => mine.id === h.id));
  const statusBody =
    staff.status === 'pending_verification'
      ? t('admin.manage.pendingBody', { date: formatDate(staff.createdAt) })
      : t(`admin.manage.${staff.status}Body` as 'admin.manage.activeBody');

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={staff.fullName}
      description={t(`roles.${staff.role}`)}
      footer={
        <Button variant="secondary" onClick={onClose}>
          {t('common.close')}
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        {message && <Alert tone="success" title={message} announce />}
        {failure && (
          <Alert tone="critical" title={t('admin.manage.failed')} announce>
            {failure}
          </Alert>
        )}

        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[0.9375rem]">
          <dt className="text-ink-muted">{t('admin.manage.email')}</dt>
          <dd dir="ltr" className="text-start">
            {staff.email}
          </dd>
          <dt className="text-ink-muted">{t('admin.manage.phone')}</dt>
          <dd dir="ltr" className="text-start">
            {staff.phone ?? t('admin.manage.notGiven')}
          </dd>
          <dt className="text-ink-muted">{t('admin.manage.workplace')}</dt>
          <dd>{workplaceOf(staff, t)}</dd>
          {roleDetailOf(staff) && (
            <>
              <dt className="text-ink-muted">{staff.specialty ? t('admin.manage.specialty') : t('admin.manage.jobTitle')}</dt>
              <dd>{roleDetailOf(staff)}</dd>
            </>
          )}
          {staff.licenseNumber && (
            <>
              <dt className="text-ink-muted">{t('admin.manage.license')}</dt>
              <dd className="tabular-nums">{staff.licenseNumber}</dd>
            </>
          )}
          <dt className="text-ink-muted">{t('admin.manage.created')}</dt>
          <dd>{formatDate(staff.createdAt)}</dd>
          <dt className="text-ink-muted">{t('admin.manage.lastSignIn')}</dt>
          <dd>{staff.lastLoginAt ? formatDateTime(staff.lastLoginAt) : t('admin.staff.never')}</dd>
        </dl>

        <section aria-labelledby="account-heading" className="flex flex-col gap-3 border-t border-line pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 ref={heading} tabIndex={-1} id="account-heading" className="font-semibold outline-none">
              {t('admin.manage.accountHeading')}
            </h3>
            <Badge tone={STATUS_TONE[staff.status]}>{t(`admin.status.${staff.status}`)}</Badge>
          </div>
          <p className="text-[0.9375rem] text-ink-muted">{isMe ? t('admin.manage.yourAccount') : statusBody}</p>
          {!isMe && confirming && (
            <div ref={confirmBox} tabIndex={-1} className="flex flex-col gap-3 rounded-md border border-line bg-ground p-3.5 outline-none focus-visible:ring-2 focus-visible:ring-id-700">
              <p className="text-[0.9375rem]">{t(`admin.manage.confirm.${confirming}`, { name: staff.fullName })}</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="danger" size="sm" loading={statusState.loading} onClick={() => void changeStatus(TARGET[confirming])}>
                  {t(`admin.manage.confirm.yes.${confirming}`)}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setConfirming(undefined);
                    heading.current?.focus();
                  }}
                >
                  {t('admin.manage.confirm.back')}
                </Button>
              </div>
            </div>
          )}
          {!isMe && !confirming && (
            <div className="flex flex-wrap gap-2">
              {staff.status === 'pending_verification' && (
                <>
                  <Button size="sm" variant="secondary" loading={resendState.loading} onClick={() => void run(() => resend({ variables: { userId: staff.id } }), t('admin.manage.resent', { email: staff.email }))}>
                    {t('admin.manage.resend')}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setConfirming('cancel')}>
                    {t('admin.manage.cancelInvitation')}
                  </Button>
                </>
              )}
              {staff.status === 'active' && (
                <>
                  <Button size="sm" variant="secondary" onClick={() => setConfirming('suspend')}>
                    {t('admin.manage.suspend')}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setConfirming('deactivate')}>
                    {t('admin.manage.deactivate')}
                  </Button>
                </>
              )}
              {(staff.status === 'suspended' || staff.status === 'deactivated') && (
                <Button size="sm" loading={statusState.loading} onClick={() => void changeStatus('active')}>
                  {t('admin.manage.reactivate')}
                </Button>
              )}
            </div>
          )}
        </section>

        {staff.role === 'doctor' && staff.doctorId && (
          <section aria-labelledby="hospitals-heading" className="flex flex-col gap-3 border-t border-line pt-4">
            <div>
              <h3 id="hospitals-heading" className="font-semibold">
                {t('admin.manage.hospitalsHeading')}
              </h3>
              <p className="text-[0.9375rem] text-ink-muted">{t('admin.manage.hospitalsIntro')}</p>
            </div>
            {staff.hospitals.length ? (
              <ul className="flex flex-col divide-y divide-line rounded-md border border-line">
                {staff.hospitals.map((h) => (
                  <li key={h.id} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span>{h.name}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={Trash2}
                      loading={removeState.loading}
                      aria-label={t('admin.manage.removeFrom', { hospital: h.name })}
                      onClick={() => void run(() => removeHospital({ variables: { doctorId: staff.doctorId!, hospitalId: h.id } }), t('admin.manage.removed', { hospital: h.name }))}
                    >
                      {t('common.remove')}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[0.9375rem]">{t('admin.manage.noHospitals')}</p>
            )}
            {others.length > 0 && (
              <form onSubmit={add} className="flex flex-wrap items-end gap-2">
                <SelectField label={t('admin.manage.addHospital')} className="min-w-0 flex-1" value={hospitalToAdd} onChange={(e) => setHospitalToAdd(e.target.value)}>
                  <option value="">{t('admin.manage.chooseHospital')}</option>
                  {others.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </SelectField>
                <Button type="submit" variant="secondary" disabled={!hospitalToAdd} loading={addState.loading}>
                  {t('admin.manage.add')}
                </Button>
              </form>
            )}
          </section>
        )}

        <Link to={`/admin/audit?actor=${staff.id}`} className="inline-flex items-center gap-2 self-start font-medium text-id-800 underline-offset-4 hover:underline">
          <ScrollText aria-hidden className="size-4" />
          {t('admin.manage.activity')}
        </Link>
      </div>
    </Dialog>
  );
}
