import { describe, expect, it } from 'vitest';
import { addDays, dateIn, isTimeZone, zonedInstant } from './zonedTime.js';

describe('zoned time', () => {
  it('turns a Cairo wall-clock time into the right instant, winter and summer', () => {
    // Cairo is UTC+2 in winter and UTC+3 with daylight saving (late April to late October).
    expect(zonedInstant('2026-01-15', '08:00', 'Africa/Cairo').toISOString()).toBe('2026-01-15T06:00:00.000Z');
    expect(zonedInstant('2026-07-15', '08:00', 'Africa/Cairo').toISOString()).toBe('2026-07-15T05:00:00.000Z');
    expect(zonedInstant('2026-07-15', '23:30', 'UTC').toISOString()).toBe('2026-07-15T23:30:00.000Z');
  });

  it('gives the calendar date where the patient is', () => {
    const lateEvening = new Date('2026-01-15T23:30:00Z'); // 01:30 on the 16th in Cairo
    expect(dateIn(lateEvening, 'Africa/Cairo')).toBe('2026-01-16');
    expect(dateIn(lateEvening, 'UTC')).toBe('2026-01-15');
  });

  it('adds days across months and years', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('knows real time zones from made-up ones', () => {
    expect(isTimeZone('Africa/Cairo')).toBe(true);
    expect(isTimeZone('Mars/Olympus_Mons')).toBe(false);
  });
});
