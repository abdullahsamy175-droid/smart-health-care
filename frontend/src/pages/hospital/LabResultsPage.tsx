import { useMutation } from '@apollo/client/react';
import { ArrowLeft, Plus, Save, Trash2 } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { PageHeader } from '../../app/PageHeader';
import { PageError, PageLoading } from '../../app/PageStatus';
import type { LabResultFlag } from '../../gql/graphql';
import { RecordLabResultsMutation } from '../../hospital/documents';
import { readError } from '../../lib/errors';
import { formatDate } from '../../lib/format';
import { MAX_UPLOAD_MB, UPLOAD_ACCEPT, uploadProblem, uploadRecordFile } from '../../lib/upload';
import { usePatientRecord } from '../../record/usePatientRecord';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { FileField, SelectField, TextAreaField, TextField } from '../../ui/Field';
import { ageOn } from '../../ui/IdentityBand';
import { useUploadMessage } from './StaffDialogs';

const FLAGS: LabResultFlag[] = ['normal', 'low', 'high', 'critical_low', 'critical_high', 'abnormal'];

interface Row {
  key: number;
  analyte: string;
  value: string;
  unit: string;
  range: string;
  flag: LabResultFlag | '';
}
type RowErrors = { analyte?: string; value?: string };

const blankRow = (key: number): Row => ({ key, analyte: '', value: '', unit: '', range: '', flag: '' });
const isBlank = (r: Row) => !r.analyte.trim() && !r.value.trim() && !r.unit.trim() && !r.range.trim() && !r.flag;

/**
 * Entering a lab report: completing a test ordered at this hospital (?order=…) or filing one
 * that wasn't ordered here. Each result, a summary and the lab's report file are all optional,
 * but at least one is needed. The patient is told their results are ready.
 */
export function LabResultsPage() {
  const { patientId = '' } = useParams();
  const [params] = useSearchParams();
  const orderId = params.get('order');
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const fromLab = (location.state as { from?: string } | null)?.from === 'lab';
  const backTo = fromLab ? '/hospital/lab' : `/hospital/patients/${patientId}`;
  const { access, record, has } = usePatientRecord(patientId);

  const back = (
    <Link to={backTo} className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-id-800 underline-offset-4 hover:underline">
      <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />
      {fromLab ? t('hospital.results.backToLab') : t('hospital.results.backToRecord')}
    </Link>
  );

  if (access.loading && !access.data) return <PageLoading />;
  if (access.error && !access.data) return <PageError error={access.error} onRetry={() => void access.refetch()} />;
  if (!has('labs')) {
    return (
      <div className="flex max-w-3xl flex-col gap-6">
        {back}
        <PageHeader title={t('hospital.results.title')} />
        <Alert tone="warning" title={t('hospital.results.noAccessTitle')}>
          {t('hospital.results.noAccessBody')}
        </Alert>
      </div>
    );
  }
  if (record.loading && !record.data) return <PageLoading />;
  if (record.error && !record.data) return <PageError error={record.error} onRetry={() => void record.refetch()} />;

  const rec = record.data!.patientRecord;
  const order = orderId ? rec.labReports?.find((r) => r.id === orderId) : undefined;
  const open = order && (order.status === 'ordered' || order.status === 'in_progress');
  const d = rec.demographics ?? null;
  const name = d ? `${d.firstName} ${d.lastName}` : t('hospital.nameHidden');

  if (orderId && !open) {
    return (
      <div className="flex max-w-3xl flex-col gap-6">
        {back}
        <PageHeader title={t('hospital.results.title')} />
        <Alert tone="info" title={order ? t('hospital.results.closedTitle', { test: order.testName }) : t('hospital.results.missingTitle')}>
          {t('hospital.results.closedBody')}
        </Alert>
      </div>
    );
  }

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      {back}
      <PageHeader
        title={order ? t('hospital.results.title') : t('hospital.results.titleNew')}
        description={order ? t('hospital.results.forOrder', { test: order.testName, date: formatDate(order.orderedAt) }) : t('hospital.results.introNew')}
      />
      <div className="rounded-md border border-id-200 bg-id-50 px-4 py-3">
        <p className="text-sm text-ink-muted">{t('hospital.results.patient')}</p>
        <p className="text-lg font-semibold">{name}</p>
        {d && (
          <p className="text-sm text-ink-muted">
            {t('patient.age', { count: ageOn(d.dateOfBirth) })} · {t(`sex.${d.gender === 'female' ? 'female' : 'male'}`)} · {t('nid.maskedSummary', { last4: d.nationalIdMasked.slice(-4) })}
          </p>
        )}
      </div>
      <ResultsForm
        patientId={patientId}
        patientName={d?.firstName ?? null}
        order={order ? { id: order.id, testName: order.testName } : null}
        onSaved={(test) => navigate(backTo, { state: { notice: t('hospital.results.saved', { test }) } })}
      />
    </div>
  );
}

function ResultsForm({ patientId, patientName, order, onSaved }: { patientId: string; patientName: string | null; order: { id: string; testName: string } | null; onSaved: (test: string) => void }) {
  const { t } = useTranslation();
  const uploadMessage = useUploadMessage();
  const nextKey = useRef(1);
  const [testName, setTestName] = useState('');
  const [rows, setRows] = useState<Row[]>([blankRow(0)]);
  const [summary, setSummary] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [testError, setTestError] = useState<string>();
  const [rowErrors, setRowErrors] = useState<Record<number, RowErrors>>({});
  const [fileError, setFileError] = useState<string>();
  const [failure, setFailure] = useState<{ title: string; body?: string }>();
  const [uploading, setUploading] = useState(false);
  const testRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const fieldRefs = useRef(new Map<string, HTMLInputElement | null>());
  const [save, { loading }] = useMutation(RecordLabResultsMutation, { refetchQueries: ['PatientRecord', 'HospitalLabOrders'] });

  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const addRow = () => {
    const key = nextKey.current++;
    setRows((rs) => [...rs, blankRow(key)]);
    requestAnimationFrame(() => fieldRefs.current.get(`${key}-analyte`)?.focus());
  };
  const removeRow = (key: number) => {
    const index = rows.findIndex((r) => r.key === key);
    setRows((rs) => rs.filter((r) => r.key !== key));
    const neighbour = rows[index + 1] ?? rows[index - 1];
    requestAnimationFrame(() => (neighbour ? fieldRefs.current.get(`${neighbour.key}-analyte`)?.focus() : document.getElementById('add-result')?.focus()));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFailure(undefined);
    const filled = rows.filter((r) => !isBlank(r));
    const errs: Record<number, RowErrors> = {};
    for (const r of filled) {
      const re: RowErrors = {};
      if (!r.analyte.trim()) re.analyte = t('hospital.results.analyteMissing');
      if (!r.value.trim()) re.value = t('hospital.results.valueMissing');
      if (re.analyte || re.value) errs[r.key] = re;
    }
    const nameError = !order && !testName.trim() ? t('hospital.results.testNameMissing') : undefined;
    const fileProblem = file ? uploadProblem(file) : undefined;
    const fError = fileProblem === 'fileType' ? t('hospital.file.wrongType') : fileProblem === 'fileSize' ? t('hospital.file.tooBig', { mb: MAX_UPLOAD_MB }) : undefined;
    setTestError(nameError);
    setRowErrors(errs);
    setFileError(fError);
    const firstRow = filled.find((r) => errs[r.key]);
    if (nameError) return testRef.current?.focus();
    if (firstRow) return fieldRefs.current.get(`${firstRow.key}-${errs[firstRow.key]!.analyte ? 'analyte' : 'value'}`)?.focus();
    if (fError) return fileRef.current?.focus();
    if (filled.length === 0 && !summary.trim() && !file) {
      setFailure({ title: t('hospital.results.nothing') });
      return;
    }

    let fileId: string | null = null;
    if (file) {
      setUploading(true);
      try {
        fileId = (await uploadRecordFile(patientId, 'labs', file)).id;
      } catch (err) {
        setFailure({ title: t('hospital.file.failed'), body: uploadMessage(err) });
        setUploading(false);
        return;
      }
      setUploading(false);
    }
    try {
      const res = await save({
        variables: {
          input: {
            patientId,
            ...(order ? { labReportId: order.id } : { testName: testName.trim() }),
            summary: summary.trim() || null,
            fileId,
            results: filled.map((r) => ({ analyte: r.analyte.trim(), value: r.value.trim(), unit: r.unit.trim() || null, referenceRange: r.range.trim() || null, flag: r.flag || null })),
          },
        },
      });
      onSaved(res.data!.recordLabResults.testName);
    } catch (err) {
      const problem = readError(err);
      const m = /^results\.(\d+)\.(analyte|value)$/.exec(problem.field ?? '');
      if (problem.field === 'testName') {
        setTestError(problem.message);
        testRef.current?.focus();
      } else if (m && filled[Number(m[1])]) {
        const row = filled[Number(m[1])]!;
        setRowErrors({ [row.key]: { [m[2]!]: problem.message } });
        fieldRefs.current.get(`${row.key}-${m[2]}`)?.focus();
      } else {
        setFailure({ title: t('common.saveFailed'), body: problem.code === 'NETWORK' ? t('auth.errors.network') : problem.message });
      }
    }
  };

  const busy = uploading || loading;
  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-6">
      {failure && (
        <Alert tone="critical" title={failure.title} announce>
          {failure.body}
        </Alert>
      )}
      {!order && <TextField ref={testRef} label={t('hospital.results.testName')} hint={t('hospital.results.testNameHint')} value={testName} onChange={(e) => setTestName(e.target.value)} error={testError} maxLength={200} className="max-w-lg" />}

      <section aria-labelledby="results-heading" className="flex flex-col gap-3">
        <div>
          <h2 id="results-heading" className="text-lg font-semibold">
            {t('hospital.results.resultsHeading')}
          </h2>
          <p className="text-sm text-ink-muted">{t('hospital.results.resultsHint')}</p>
        </div>
        <ol className="flex flex-col gap-3">
          {rows.map((r, i) => (
            <li key={r.key}>
              <fieldset className="rounded-md border border-line bg-surface p-4">
                <legend className="px-1 text-sm font-medium text-ink-muted">{t('hospital.results.rowLegend', { n: i + 1 })}</legend>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1.4fr)]">
                  <TextField ref={(el) => void fieldRefs.current.set(`${r.key}-analyte`, el)} label={t('hospital.results.analyte')} value={r.analyte} onChange={(e) => update(r.key, { analyte: e.target.value })} error={rowErrors[r.key]?.analyte} maxLength={200} />
                  <TextField ref={(el) => void fieldRefs.current.set(`${r.key}-value`, el)} label={t('hospital.results.value')} value={r.value} onChange={(e) => update(r.key, { value: e.target.value })} error={rowErrors[r.key]?.value} dir="ltr" inputClassName="tabular text-start" maxLength={100} />
                  <TextField label={t('hospital.results.unit')} optional value={r.unit} onChange={(e) => update(r.key, { unit: e.target.value })} dir="ltr" inputClassName="text-start" maxLength={50} />
                  <TextField label={t('hospital.results.range')} optional value={r.range} onChange={(e) => update(r.key, { range: e.target.value })} dir="ltr" inputClassName="tabular text-start" maxLength={100} />
                  <SelectField label={t('hospital.results.flag')} optional value={r.flag} onChange={(e) => update(r.key, { flag: e.target.value as LabResultFlag | '' })}>
                    <option value="">{t('hospital.results.flagNone')}</option>
                    {FLAGS.map((f) => (
                      <option key={f} value={f}>
                        {t(`record.labFlag.${f}` as 'record.labFlag.normal')}
                      </option>
                    ))}
                  </SelectField>
                </div>
                {rows.length > 1 && (
                  <Button size="sm" variant="ghost" icon={Trash2} className="mt-3" onClick={() => removeRow(r.key)} aria-label={t('hospital.results.removeRow', { n: i + 1 })}>
                    {t('hospital.results.remove')}
                  </Button>
                )}
              </fieldset>
            </li>
          ))}
        </ol>
        <div>
          <Button id="add-result" variant="secondary" icon={Plus} onClick={addRow}>
            {t('hospital.results.addRow')}
          </Button>
        </div>
      </section>

      <TextAreaField label={t('hospital.results.summary')} hint={t('hospital.results.summaryHint')} optional value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={5000} className="max-w-2xl" />
      <FileField
        ref={fileRef}
        label={t('hospital.results.file')}
        hint={t('hospital.file.hint', { mb: MAX_UPLOAD_MB })}
        optional
        accept={UPLOAD_ACCEPT}
        onChange={(e) => {
          setFile(e.target.files?.[0] ?? null);
          setFileError(undefined);
        }}
        error={fileError}
        className="max-w-2xl"
      />

      <div className="flex flex-col gap-3 border-t border-line pt-5">
        <p className="text-ink-muted">{t('hospital.results.notify', { name: patientName ?? t('hospital.thePatient') })}</p>
        <div>
          <Button type="submit" icon={Save} loading={busy}>
            {t('hospital.results.save')}
          </Button>
        </div>
      </div>
    </form>
  );
}
