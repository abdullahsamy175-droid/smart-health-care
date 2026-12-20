import { describe, expect, it } from 'vitest';
import { saraRecord } from '../test/patient';
import { buildTimeline, byMonth, filterTimeline, KINDS, placesIn, type Kind } from './timelineEvents';

const sara = () => saraRecord().myRecord;
const all = new Set<Kind>(KINDS);

describe('buildTimeline', () => {
  it('turns every part of Sara’s record into one history, newest first', () => {
    const events = buildTimeline(sara());
    expect(events.map((e) => e.id)).toEqual([
      'lab:lab-sara-cbc', // ordered today
      'rx:rx-paracetamol', // yesterday
      'visit:enc-karim', // 9 days ago
      // 120 days ago, all at the same moment: kept in a stable order
      'disp:disp-salb',
      'dx:dx-asthma',
      'rx:rx-salbutamol',
      'visit:enc-amal',
    ]);
  });

  it('carries who and where for each event', () => {
    const byId = new Map(buildTimeline(sara()).map((e) => [e.id, e]));
    expect(byId.get('disp:disp-salb')).toMatchObject({ kind: 'dispensing', place: 'Lotus Pharmacy', person: null });
    expect(byId.get('dx:dx-asthma')).toMatchObject({ place: 'Nile Valley General Hospital', person: 'Dr Amal Hassan' });
    expect(byId.get('rx:rx-paracetamol')).toMatchObject({ place: null, person: 'Dr Karim Fathy' });
  });

  it('adds a second event when a lab’s results come in', () => {
    const ordered = sara().labReports![0]!;
    const lab = { ...ordered, status: 'completed', resultedAt: new Date(new Date(ordered.orderedAt).getTime() + 3_600_000).toISOString() };
    const events = buildTimeline({ labReports: [lab] });
    expect(events.map((e) => (e.kind === 'lab' ? e.stage : null))).toEqual(['resulted', 'ordered']);
  });

  it('never puts a handover before its prescription, even when the clocks disagree', () => {
    const rx = sara().prescriptions!.find((p) => p.id === 'rx-salbutamol')!;
    const issued = Date.parse(rx.issuedAt);
    const early = { ...rx, dispensations: rx.dispensations!.map((d) => ({ ...d, dispensedAt: new Date(issued - 1000).toISOString() })) };
    const events = buildTimeline({ prescriptions: [early] });
    expect(events.map((e) => e.id)).toEqual(['disp:disp-salb', 'rx:rx-salbutamol']);
    // The date shown is still the one recorded.
    expect(events[0]!.at).toBe(new Date(issued - 1000).toISOString());
  });

  it('leaves out parts the reader may not see', () => {
    const { encounters } = sara();
    expect(buildTimeline({ encounters, diagnoses: null, prescriptions: undefined }).every((e) => e.kind === 'visit')).toBe(true);
    expect(buildTimeline({})).toEqual([]);
  });
});

describe('filterTimeline', () => {
  const events = buildTimeline(sara());

  it('keeps only the chosen kinds', () => {
    const kinds = new Set<Kind>(['prescription', 'dispensing']);
    expect(filterTimeline(events, { kinds, place: '', words: '' }).map((e) => e.id)).toEqual(['rx:rx-paracetamol', 'disp:disp-salb', 'rx:rx-salbutamol']);
  });

  it('keeps one hospital or pharmacy', () => {
    expect(filterTimeline(events, { kinds: all, place: 'Lotus Pharmacy', words: '' }).map((e) => e.id)).toEqual(['disp:disp-salb']);
  });

  it('matches every word, in any case, against medicines, tests, people and places', () => {
    const find = (words: string) => filterTimeline(events, { kinds: all, place: '', words }).map((e) => e.id);
    expect(find('SALBUTAMOL')).toEqual(['disp:disp-salb', 'rx:rx-salbutamol']);
    expect(find('thyroid')).toEqual(['lab:lab-sara-cbc']);
    expect(find('amal asthma')).toEqual(['dx:dx-asthma']);
    expect(find('J45.40')).toEqual(['dx:dx-asthma']);
    expect(find('nothing like this')).toEqual([]);
  });
});

describe('grouping', () => {
  it('lists each place once, in order', () => {
    expect(placesIn(buildTimeline(sara()))).toEqual(['Lotus Pharmacy', 'Nile Valley General Hospital']);
  });

  it('groups by month without reordering', () => {
    const at = (iso: string) => ({ ...sara().encounters![0]!, id: iso, occurredAt: iso });
    const events = buildTimeline({ encounters: [at('2026-03-30T10:00:00'), at('2026-03-02T10:00:00'), at('2026-01-15T10:00:00')] });
    expect(byMonth(events).map((g) => [g.month, g.events.length])).toEqual([
      ['2026-03', 2],
      ['2026-01', 1],
    ]);
  });
});
