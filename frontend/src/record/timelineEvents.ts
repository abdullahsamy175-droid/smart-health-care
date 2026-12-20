import type {
  RecordDiagnosisFieldsFragment,
  RecordEncounterFieldsFragment,
  RecordFileFieldsFragment,
  RecordLabFieldsFragment,
  RecordPrescriptionFieldsFragment,
  TimelineDiagnosisFieldsFragment,
  TimelinePrescriptionFieldsFragment,
} from '../gql/graphql';

/*
 * The unified history (FR2.1): every visit, diagnosis, prescription, pharmacy handover, lab
 * order, lab result and file of a record as one list, newest first. Built from the record parts
 * the reader may see; a part they may not see is simply absent (null), never guessed at.
 */

export const KINDS = ['visit', 'diagnosis', 'prescription', 'dispensing', 'lab', 'file'] as const;
export type Kind = (typeof KINDS)[number];

type Diagnosis = RecordDiagnosisFieldsFragment & Partial<TimelineDiagnosisFieldsFragment>;
type Prescription = RecordPrescriptionFieldsFragment & Partial<TimelinePrescriptionFieldsFragment>;
type Handover = NonNullable<TimelinePrescriptionFieldsFragment['dispensations']>[number];

export type TimelineEvent =
  | { kind: 'visit'; id: string; at: string; place: string | null; person: string | null; visit: RecordEncounterFieldsFragment }
  | { kind: 'diagnosis'; id: string; at: string; place: string | null; person: string | null; diagnosis: Diagnosis }
  | { kind: 'prescription'; id: string; at: string; place: string | null; person: string | null; prescription: Prescription }
  | { kind: 'dispensing'; id: string; at: string; place: string | null; person: string | null; handover: Handover; prescription: Prescription }
  | { kind: 'lab'; id: string; at: string; place: string | null; person: string | null; lab: RecordLabFieldsFragment; stage: 'ordered' | 'resulted' }
  | { kind: 'file'; id: string; at: string; place: string | null; person: string | null; file: RecordFileFieldsFragment };

export interface TimelineParts {
  encounters?: RecordEncounterFieldsFragment[] | null;
  diagnoses?: Diagnosis[] | null;
  prescriptions?: Prescription[] | null;
  labReports?: RecordLabFieldsFragment[] | null;
  documents?: RecordFileFieldsFragment[] | null;
}

/** Every event of the parts given, newest first. Same-moment events keep a stable order. */
export function buildTimeline(parts: TimelineParts): TimelineEvent[] {
  const events: TimelineEvent[] = [];
  for (const v of parts.encounters ?? []) {
    events.push({ kind: 'visit', id: `visit:${v.id}`, at: v.occurredAt, place: v.hospitalName ?? null, person: v.doctorName ?? null, visit: v });
  }
  for (const d of parts.diagnoses ?? []) {
    events.push({ kind: 'diagnosis', id: `dx:${d.id}`, at: d.diagnosedAt, place: d.hospitalName ?? null, person: d.doctorName, diagnosis: d });
  }
  for (const p of parts.prescriptions ?? []) {
    events.push({ kind: 'prescription', id: `rx:${p.id}`, at: p.issuedAt, place: p.hospitalName ?? null, person: p.doctorName, prescription: p });
    for (const h of p.dispensations ?? []) {
      events.push({ kind: 'dispensing', id: `disp:${h.id}`, at: h.dispensedAt, place: h.pharmacyName, person: null, handover: h, prescription: p });
    }
  }
  for (const l of parts.labReports ?? []) {
    events.push({ kind: 'lab', id: `lab:${l.id}`, at: l.orderedAt, place: l.hospitalName ?? null, person: null, lab: l, stage: 'ordered' });
    if (l.resultedAt) events.push({ kind: 'lab', id: `labres:${l.id}`, at: l.resultedAt, place: l.hospitalName ?? null, person: null, lab: l, stage: 'resulted' });
  }
  for (const f of parts.documents ?? []) {
    events.push({ kind: 'file', id: `file:${f.id}`, at: f.createdAt, place: null, person: f.uploadedBy, file: f });
  }
  return events.sort((a, b) => orderOf(b) - orderOf(a) || a.id.localeCompare(b.id));
}

/**
 * When an event sorts: its instant (not its text, as the API may send different fractions of a
 * second). A handover never sorts before its prescription: the prescription's time comes from the
 * server and the handover's from the database, and their clocks can differ by a moment.
 */
function orderOf(e: TimelineEvent): number {
  const at = Date.parse(e.at);
  return e.kind === 'dispensing' ? Math.max(at, Date.parse(e.prescription.issuedAt) + 1) : at;
}

/** The words a search matches against: what happened, who, where, and the medicines or tests. */
export function searchText(e: TimelineEvent): string {
  const words: Array<string | null | undefined> = [e.place, e.person];
  switch (e.kind) {
    case 'visit':
      words.push(e.visit.chiefComplaint, e.visit.notes);
      break;
    case 'diagnosis':
      words.push(e.diagnosis.description, e.diagnosis.icd10Code, e.diagnosis.notes);
      break;
    case 'prescription':
      words.push(e.prescription.notes, ...e.prescription.items.flatMap((i) => [i.genericName, i.brandName]));
      break;
    case 'dispensing':
      words.push(e.prescription.doctorName, ...e.handover.items.map((i) => i.genericName));
      break;
    case 'lab':
      words.push(e.lab.testName, e.lab.summary, ...e.lab.results.map((r) => r.analyte));
      break;
    case 'file':
      words.push(e.file.originalName);
      break;
  }
  return words.filter(Boolean).join(' ').toLocaleLowerCase();
}

export interface TimelineFilter {
  kinds: ReadonlySet<Kind>;
  /** A hospital or pharmacy name, or '' for everywhere. */
  place: string;
  words: string;
}

export function filterTimeline(events: TimelineEvent[], filter: TimelineFilter): TimelineEvent[] {
  const terms = filter.words.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return events.filter((e) => {
    if (!filter.kinds.has(e.kind)) return false;
    if (filter.place && e.place !== filter.place) return false;
    if (terms.length === 0) return true;
    const text = searchText(e);
    return terms.every((t) => text.includes(t));
  });
}

/** The hospitals and pharmacies that appear in the history, for the "where" filter. */
export function placesIn(events: TimelineEvent[]): string[] {
  return [...new Set(events.map((e) => e.place).filter((p): p is string => Boolean(p)))].sort((a, b) => a.localeCompare(b));
}

/** Events grouped by calendar month, keeping their order. The key is "YYYY-MM" in local time. */
export function byMonth(events: TimelineEvent[]): Array<{ month: string; events: TimelineEvent[] }> {
  const groups: Array<{ month: string; events: TimelineEvent[] }> = [];
  for (const e of events) {
    const d = new Date(e.at);
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const last = groups.at(-1);
    if (last?.month === month) last.events.push(e);
    else groups.push({ month, events: [e] });
  }
  return groups;
}
