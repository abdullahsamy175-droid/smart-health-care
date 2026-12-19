/**
 * npm run audit:verify
 * Checks the whole audit hash chain. Exit code 0 = intact, 1 = tampering detected, 2 = error.
 */
import { closeDatabase } from '../db/client.js';
import { verifyAuditChain } from '../services/audit/index.js';

try {
  const report = await verifyAuditChain();
  if (report.valid) {
    console.log(`Audit chain intact: ${report.checkedRows} entries verified (last id ${report.lastId ?? 'none'}).`);
  } else {
    const p = report.problem!;
    console.error(`AUDIT CHAIN BROKEN at entry ${p.auditId ?? '(end)'}: ${p.kind} - ${p.detail}`);
    const n = report.checkedRows;
    console.error(`${n} ${n === 1 ? 'entry' : 'entries'} before it verified correctly.`);
  }
  process.exitCode = report.valid ? 0 : 1;
} catch (err) {
  console.error('Could not verify the audit chain:', err instanceof Error ? err.message : err);
  process.exitCode = 2;
} finally {
  await closeDatabase();
}
