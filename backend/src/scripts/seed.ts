/**
 * Fills an EMPTY development database with synthetic demo data:  npm run db:seed
 * Refuses in production and on a database that already has data. See docs/SEED.md.
 */
import { closeDatabase } from '../db/client.js';
import { DEMO_PASSWORD, SeedRefusedError, seedDemo } from '../seed/demo.js';

async function main(): Promise<number> {
  try {
    const started = Date.now();
    const summary = await seedDemo();
    console.log(`Demo data created in ${((Date.now() - started) / 1000).toFixed(1)} s. All of it is synthetic.\n`);
    console.log(`Every demo account signs in with the password: ${DEMO_PASSWORD}\n`);
    const width = Math.max(...summary.accounts.map((a) => a.email.length));
    let role = '';
    for (const a of summary.accounts) {
      if (a.role !== role) console.log(`  ${(role = a.role)}`);
      console.log(`    ${a.email.padEnd(width)}  ${a.name}: ${a.note}`);
    }
    console.log('\nPrescription codes to try as a pharmacist:');
    for (const p of summary.prescriptionCodes) console.log(`    ${p.code}  ${p.note}`);
    return 0;
  } catch (err) {
    if (err instanceof SeedRefusedError) {
      console.error(err.message);
      return 1;
    }
    console.error('Seeding failed:', err);
    return 2;
  }
}

main().then(async (code) => {
  await closeDatabase();
  process.exitCode = code;
});
