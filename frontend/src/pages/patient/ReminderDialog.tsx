import { useMutation } from '@apollo/client/react';
import { Plus, X } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { readError } from '../../lib/errors';
import { localTimeZone, MyRemindersQuery, SetReminderMutation, suggestTimes } from '../../patient/reminders';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { TextField } from '../../ui/Field';

export interface ReminderTarget {
  itemId: string;
  medicine: string;
  dosage: string;
  frequency: string;
  /** The times already set, when changing them. */
  times?: string[];
}

const MAX_TIMES = 6;

/** Set or change the times of day to be reminded about one medicine. */
export function ReminderDialog({ target, onClose, onSaved }: { target: ReminderTarget | null; onClose: () => void; onSaved: (message: string) => void }) {
  const { t } = useTranslation();
  const formId = useId();
  const [times, setTimes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [save, { loading }] = useMutation(SetReminderMutation, { refetchQueries: [{ query: MyRemindersQuery }], awaitRefetchQueries: true });
  const zone = localTimeZone();

  useEffect(() => {
    if (!target) return;
    setTimes(target.times ?? suggestTimes(target.frequency));
    setError(null);
    setFailure(null);
  }, [target]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!target) return;
    const chosen = [...new Set(times.filter(Boolean))].sort();
    if (chosen.length === 0) return setError(t('reminders.needTime'));
    setError(null);
    setFailure(null);
    try {
      await save({ variables: { input: { prescriptionItemId: target.itemId, times: chosen, timeZone: zone } } });
      onSaved(t('reminders.saved', { medicine: target.medicine, times: chosen.join(', ') }));
      onClose();
    } catch (e) {
      const info = readError(e);
      setFailure(info.code === 'NETWORK' ? t('auth.errors.network') : info.message);
    }
  };

  return (
    <Dialog
      open={!!target}
      onClose={onClose}
      title={target ? t('reminders.dialogTitle', { medicine: target.medicine }) : ''}
      description={target ? t('reminders.dialogDescription', { dosage: target.dosage, frequency: target.frequency }) : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} loading={loading}>
            {t('reminders.save')}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-3">
        {failure && <Alert tone="critical" title={failure} announce />}
        <ul className="flex flex-col gap-3">
          {times.map((time, i) => (
            <li key={i} className="flex items-end gap-2">
              <TextField
                className="flex-1"
                label={t('reminders.time', { n: i + 1 })}
                type="time"
                value={time}
                onChange={(e) => setTimes((all) => all.map((v, j) => (j === i ? e.target.value : v)))}
              />
              {times.length > 1 && (
                <Button variant="ghost" icon={X} aria-label={t('reminders.removeTime', { n: i + 1 })} onClick={() => setTimes((all) => all.filter((_, j) => j !== i))} />
              )}
            </li>
          ))}
        </ul>
        {error && (
          <p role="alert" className="font-medium text-critical-700">
            {error}
          </p>
        )}
        {times.length < MAX_TIMES && (
          <div>
            <Button variant="secondary" size="sm" icon={Plus} onClick={() => setTimes((all) => [...all, '12:00'])}>
              {t('reminders.addTime')}
            </Button>
          </div>
        )}
        <p className="text-sm text-ink-muted">{t('reminders.zone', { zone })}</p>
      </form>
    </Dialog>
  );
}
