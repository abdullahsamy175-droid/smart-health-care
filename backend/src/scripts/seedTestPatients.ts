/**
 * Adds 100 synthetic test patients to a database that has the demo world:  npm run db:seed:patients
 * Safe to run again (only missing patients are added); refuses in production. See docs/SEED.md.
 */
import { closeDatabase } from '../db/client.js';
import { DEMO_PASSWORD, SeedRefusedError } from '../seed/demo.js';
import { seedTestPatients } from '../seed/testPatients.js';

async function main(): Promise<number> {
  try {
    const started = Date.now();
    const r = await seedTestPatients();
    console.log(`Test patients: ${r.created} added, ${r.skipped} already there (${((Date.now() - started) / 1000).toFixed(1)} s). All synthetic.`);
    console.log(`They sign in as patient001@demo.test … patient100@demo.test with the password ${DEMO_PASSWORD}.`);
    console.log('Names, National IDs and what each shares are listed in docs/TEST_PATIENTS.md.');
    return 0;
  } catch (err) {
    if (err instanceof SeedRefusedError) {
      console.error(err.message);
      return 1;
    }
    console.error('Adding test patients failed:', err);
    return 2;
  }
}

main().then(async (code) => {
  await closeDatabase();
  process.exitCode = code;
});
