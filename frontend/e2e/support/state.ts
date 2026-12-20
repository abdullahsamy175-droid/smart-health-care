import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect } from '@playwright/test';

/** Written by backend/src/scripts/e2eServer.ts; same default folder. */
const STATE_DIR = process.env.E2E_STATE_DIR ?? path.join(tmpdir(), 'smart-healthcare-e2e');

interface SeedSummary {
  accounts: Array<{ email: string; name: string; role: string; note: string }>;
  prescriptionCodes: Array<{ code: string; note: string }>;
}

/** A prescription code from the seed, found by the start of its note (for example "Sara Ali"). */
export function prescriptionCode(noteStart: string): string {
  const seed = JSON.parse(readFileSync(path.join(STATE_DIR, 'seed.json'), 'utf8')) as SeedSummary;
  const found = seed.prescriptionCodes.find((p) => p.note.startsWith(noteStart));
  if (!found) throw new Error(`No seeded prescription code for "${noteStart}"`);
  return found.code;
}

interface SentCode {
  to: string;
  purpose: string;
  code: string;
  at: number;
}

/** The newest code "emailed" to this address since `after` (a Date.now() value). */
export async function codeSentTo(email: string, after = 0): Promise<string> {
  let code = '';
  await expect
    .poll(
      () => {
        const lines = readFileSync(path.join(STATE_DIR, 'outbox.jsonl'), 'utf8').split('\n').filter(Boolean);
        const sent = lines.map((l) => JSON.parse(l) as SentCode).filter((m) => m.to === email && m.at >= after);
        code = sent.at(-1)?.code ?? '';
        return code;
      },
      { message: `a code emailed to ${email}` },
    )
    .not.toBe('');
  return code;
}
