/**
 * Creates the first admin account.
 *
 *   npm run admin:create -- --email admin@hospital.example --name "Full Name"
 *
 * Prints a one-time code. The new admin then activates the account and chooses a password
 * (activateAccount in the API, or the activation screen in the app) within 10 minutes.
 * Run it again with the same email to get a fresh code. Refused once an active admin exists.
 */
import { parseArgs } from 'node:util';
import { closeDatabase } from '../db/client.js';
import { AppError } from '../graphql/errors.js';
import { bootstrapAdmin } from '../services/admin/bootstrap.js';

async function main(): Promise<number> {
  let values: { email?: string; name?: string };
  try {
    ({ values } = parseArgs({ options: { email: { type: 'string' }, name: { type: 'string' } } }));
  } catch (err) {
    console.error((err as Error).message);
    return 2;
  }
  if (!values.email || !values.name) {
    console.error('Usage: npm run admin:create -- --email <email> --name "<full name>"');
    return 2;
  }
  try {
    const r = await bootstrapAdmin({ email: values.email, fullName: values.name });
    console.log(r.reissued ? `A new code was issued for the pending admin ${r.email}.` : `Admin account created for ${r.email} (not active yet).`);
    console.log('');
    console.log(`  One-time code: ${r.code}   (expires in 10 minutes)`);
    console.log('');
    console.log('Give this code only to that person. They activate the account and choose their own');
    console.log('password with activateAccount(email, code, password). If the code expires, run this again.');
    return 0;
  } catch (err) {
    if (err instanceof AppError) {
      console.error(err.message);
      return 1;
    }
    console.error(err);
    return 2;
  }
}

main()
  .then(async (code) => {
    await closeDatabase();
    process.exitCode = code;
  })
  .catch((err) => {
    console.error(err);
    process.exitCode = 2;
  });
