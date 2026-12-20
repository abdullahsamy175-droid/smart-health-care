import { useLazyQuery } from '@apollo/client/react';
import { Search } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { nationalIdProblem, normalizeDigits } from '../auth/validation';
import { FindPatientQuery } from './documents';
import type { FindPatientQuery as FindPatientResult } from '../gql/graphql';
import { readError } from '../lib/errors';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { TextField } from '../ui/Field';

export type Lookup = FindPatientResult['findPatient'];

const PROBLEM_KEY = { nationalIdMissing: 'doctor.patients.nidMissing', nationalIdLength: 'doctor.patients.nidLength', nationalIdInvalid: 'doctor.patients.nidInvalid' } as const;

/**
 * Exact search by National ID. The ID is never put in the address bar (it would land in the
 * browser history); a search from the top bar arrives in the navigation state instead.
 */
export function PatientFinder({
  headingId,
  submitLabel,
  initialNationalId,
  onResult,
  children,
}: {
  headingId: string;
  submitLabel: string;
  initialNationalId?: string;
  /** Told of each search's outcome (null when a new search starts), for content kept outside the announced result. */
  onResult?: (lookup: Lookup | null, nationalId: string) => void;
  children: (lookup: Lookup, nationalId: string) => ReactNode;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState(initialNationalId ?? '');
  const [error, setError] = useState<string>();
  const [searched, setSearched] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const [find, { data, loading, error: queryError }] = useLazyQuery(FindPatientQuery, { fetchPolicy: 'network-only' });

  const run = async (raw: string) => {
    const problem = nationalIdProblem(raw);
    if (problem) {
      setError(t(PROBLEM_KEY[problem]));
      input.current?.focus();
      return;
    }
    setError(undefined);
    const nationalId = normalizeDigits(raw);
    setSearched(nationalId);
    onResult?.(null, nationalId);
    try {
      const res = await find({ variables: { nationalId } });
      if (res.data) onResult?.(res.data.findPatient, nationalId);
    } catch (err) {
      const info = readError(err);
      if (info.field === 'nationalId') {
        setError(info.message);
        input.current?.focus();
      }
    }
  };

  // A search started from the top bar.
  useEffect(() => {
    if (initialNationalId) {
      setValue(initialNationalId);
      void run(initialNationalId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per search from the bar
  }, [initialNationalId]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(value);
  };

  const failure = queryError && readError(queryError);
  return (
    <div className="flex flex-col gap-4">
      <form noValidate onSubmit={submit} aria-labelledby={headingId}>
        <TextField
          ref={input}
          label={t('nid.label')}
          hint={t('doctor.patients.nationalIdHint')}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          error={error}
          inputMode="numeric"
          autoComplete="off"
          dir="ltr"
          maxLength={20}
          className="w-full max-w-lg"
          inputClassName="tabular text-start tracking-[0.06em]"
          action={
            <Button type="submit" icon={Search} loading={loading} className="h-11 shrink-0">
              {submitLabel}
            </Button>
          }
        />
      </form>
      <div aria-live="polite">
        {failure && failure.field !== 'nationalId' && (
          <Alert tone="critical" title={t('common.loadFailed')}>
            {failure.code === 'NETWORK' ? t('auth.errors.network') : failure.message}
          </Alert>
        )}
        {!loading && data && searched && children(data.findPatient, searched)}
      </div>
    </div>
  );
}
