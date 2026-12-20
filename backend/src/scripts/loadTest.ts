/**
 * Phase 6.3 load test:  npm run load:test  [-- --sessions 100 --seconds 60 --think 2000]
 *
 * The requirement: answers within 300 ms with 100 sessions at once.
 *
 * 1. Recreates its own database (smart_healthcare_load_test, on the server in DATABASE_URL),
 *    migrates it and fills it with the demo seed plus the 100 test patients. The development
 *    database is never touched; only a database whose name ends in _test is dropped.
 * 2. Starts the API as a separate process (so the load generator doesn't share its CPU), in
 *    production mode with test-only secrets and rate limits off (all sessions share one address).
 * 3. Signs in the sessions: test patients, doctors, hospital staff and a pharmacist, as below.
 * 4. Each session repeats the queries its pages send, taken from the app itself
 *    (frontend/src/gql), pausing a random 0 to --think ms between them (default 2000: about one
 *    action a second per person, brisker than real use). --think 0 sends the next request at once:
 *    a stress test of capacity rather than of 100 people. The first 5 seconds are not counted.
 * 5. Prints the response times per query and overall, and exits non-zero if the 95th percentile
 *    is 300 ms or more, or any request failed.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs, parseEnv } from 'node:util';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

const { values: args } = parseArgs({
  options: {
    sessions: { type: 'string', default: '100' },
    seconds: { type: 'string', default: '60' },
    think: { type: 'string', default: '2000' },
    port: { type: 'string', default: '4200' },
  },
});
const SESSIONS = Number(args.sessions);
const SECONDS = Number(args.seconds);
const THINK_MS = Number(args.think);
const PORT = Number(args.port);
const WARM_UP_MS = 5_000;
const TARGET_P95_MS = 300;

function databaseUrl(): string {
  const base = process.env.DATABASE_URL ?? (existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')).DATABASE_URL : undefined);
  if (!base) throw new Error('No database server: set DATABASE_URL or add backend/.env');
  const url = new URL(base);
  url.pathname = '/smart_healthcare_load_test';
  return url.toString();
}

async function resetDatabase(url: string) {
  const name = decodeURIComponent(new URL(url).pathname.slice(1));
  if (!/_test$/.test(name)) throw new Error(`Refusing to reset "${name}": load-test database names must end in _test`);
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const client = new pg.Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await client.query(`CREATE DATABASE "${name}"`);
  } finally {
    await client.end();
  }
  const pool = new pg.Pool({ connectionString: url });
  try {
    await migrate(drizzle({ client: pool }), { migrationsFolder: './drizzle', migrationsTable: '__drizzle_migrations', migrationsSchema: 'public' });
  } finally {
    await pool.end();
  }
}

/** The app's own GraphQL documents by operation name, with the fragments each one uses. */
function appDocuments(): Map<string, string> {
  const src = readFileSync(path.join('..', 'frontend', 'src', 'gql', 'gql.ts'), 'utf8');
  const sources = new Set<string>();
  for (const m of src.matchAll(/"((?:[^"\\]|\\.)*)": typeof types\./g)) sources.add(JSON.parse(`"${m[1]}"`) as string);
  const fragments = new Map<string, string>();
  const operations = new Map<string, string>();
  for (const s of sources) {
    const frag = /^\s*fragment (\w+)/.exec(s);
    if (frag) fragments.set(frag[1]!, s);
    const op = /^\s*(?:query|mutation) (\w+)/.exec(s);
    if (op) operations.set(op[1]!, s);
  }
  const withFragments = (doc: string) => {
    const used = new Set<string>();
    const walk = (text: string) => {
      for (const m of text.matchAll(/\.\.\.(\w+)/g)) {
        if (!used.has(m[1]!) && fragments.has(m[1]!)) {
          used.add(m[1]!);
          walk(fragments.get(m[1]!)!);
        }
      }
    };
    walk(doc);
    return [doc, ...[...used].map((n) => fragments.get(n)!)].join('\n');
  };
  return new Map([...operations].map(([name, doc]) => [name, withFragments(doc)]));
}

interface Session {
  role: 'patient' | 'doctor' | 'hospital_staff' | 'pharmacist';
  email: string;
  token: string;
  shared: Array<{ patientId: string; sections: string[] }>;
}

/** Who signs in: mostly patients, then the clinicians who serve them. Several sessions may share an account. */
function plan(n: number): Array<Pick<Session, 'role' | 'email'>> {
  const out: Array<Pick<Session, 'role' | 'email'>> = [];
  const patients = Math.round(n * 0.7);
  const doctors = Math.round(n * 0.2);
  const staff = Math.round(n * 0.06);
  for (let i = 0; i < patients; i++) out.push({ role: 'patient', email: `patient${String((i % 100) + 1).padStart(3, '0')}@demo.test` });
  for (let i = 0; i < doctors; i++) out.push({ role: 'doctor', email: i % 2 ? 'dr.amal@demo.test' : 'dr.karim@demo.test' });
  for (let i = 0; i < staff; i++) out.push({ role: 'hospital_staff', email: 'mona.records@demo.test' });
  while (out.length < n) out.push({ role: 'pharmacist', email: 'omar.pharm@demo.test' });
  return out;
}

const SECTION_VARS: Record<string, string> = {
  demographics: 'demographics',
  encounters: 'encounters',
  diagnoses: 'diagnoses',
  prescriptions: 'prescriptions',
  labs: 'labs',
  allergies: 'allergies',
  chronic_conditions: 'conditions',
  documents: 'documents',
};

/** What each role's pages ask for, in the order a visit would. */
const PAGES: Record<Session['role'], Array<string>> = {
  patient: ['MyRecord', 'UnreadNotifications', 'MyAppointments', 'MyReminders', 'MyNotifications', 'MyConsents'],
  doctor: ['SharedWithMe', 'ClinicAppointments', 'PatientRecord', 'MyIssuedPrescriptions', 'UnreadNotifications'],
  hospital_staff: ['SharedWithMe', 'ClinicAppointments', 'HospitalLabOrders', 'PatientRecord', 'UnreadNotifications'],
  pharmacist: ['PharmacyDispensations', 'UnreadNotifications'],
};

function variablesFor(op: string, s: Session): Record<string, unknown> {
  if (op === 'ClinicAppointments') return { past: false };
  if (op === 'PharmacyDispensations') return { paging: { limit: 50 } };
  if (op === 'PatientRecord') {
    const p = s.shared[Math.floor(Math.random() * s.shared.length)]!;
    return { patientId: p.patientId, ...Object.fromEntries(Object.entries(SECTION_VARS).map(([section, v]) => [v, p.sections.includes(section)])) };
  }
  return {};
}

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('The load test never runs against production.');
  const url = databaseUrl();
  const serverEnv = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(PORT),
    LOG_LEVEL: 'warn',
    RATE_LIMITS: 'off',
    DATABASE_URL: url,
    CORS_ORIGIN: 'http://localhost:5173',
    JWT_SECRET: 'load-test-only-jwt-secret-0123456789abcdefghijk',
    EMERGENCY_SECRET: 'load-test-only-emergency-secret-0123456789abcd',
    NID_ENC_KEY: Buffer.alloc(32, 5).toString('base64'),
    NID_HMAC_KEY: Buffer.alloc(32, 6).toString('base64'),
    BCRYPT_COST: '10',
    UPLOAD_DIR: path.join(tmpdir(), 'smart-healthcare-load-uploads'),
  };

  console.log('Preparing smart_healthcare_load_test (demo seed + 100 test patients)…');
  await resetDatabase(url);
  // The seed runs in this process, with the same configuration as the server (but not in production mode).
  Object.assign(process.env, { ...serverEnv, NODE_ENV: 'development' });
  const { seedDemo, DEMO_PASSWORD } = await import('../seed/demo.js');
  const { seedTestPatients } = await import('../seed/testPatients.js');
  const { closeDatabase } = await import('../db/client.js');
  await seedDemo();
  await seedTestPatients();
  await closeDatabase();

  const server: ChildProcess = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], { env: serverEnv, stdio: ['ignore', 'inherit', 'inherit'] });
  const endpoint = `http://localhost:${PORT}/graphql`;
  try {
    for (let i = 0; ; i++) {
      try {
        const r = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"query":"{ health { status } }"}' });
        if (r.ok) break;
      } catch {
        /* not up yet */
      }
      if (i > 100) throw new Error('The API did not start');
      await new Promise((r) => setTimeout(r, 300));
    }

    const docs = appDocuments();
    const gql = async (op: string, variables: Record<string, unknown>, token?: string) => {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ operationName: op, query: docs.get(op), variables }),
      });
      return { status: res.status, body: (await res.json()) as { data?: Record<string, any>; errors?: Array<{ message: string }> } };
    };

    console.log(`Signing in ${SESSIONS} sessions…`);
    const sessions: Session[] = [];
    for (const who of plan(SESSIONS)) {
      const r = await gql('Login', { email: who.email, password: DEMO_PASSWORD });
      const token = r.body.data?.login?.accessToken as string | undefined;
      if (!token) throw new Error(`Sign-in failed for ${who.email}: ${JSON.stringify(r.body.errors)}`);
      const s: Session = { ...who, token, shared: [] };
      if (s.role === 'doctor' || s.role === 'hospital_staff') {
        const shared = await gql('SharedWithMe', {}, token);
        s.shared = (shared.body.data?.patientsSharedWithMe ?? []) as Session['shared'];
        if (!s.shared.length) throw new Error(`${who.email} has no patients sharing with them`);
      }
      sessions.push(s);
    }
    const counts = sessions.reduce<Record<string, number>>((a, s) => ((a[s.role] = (a[s.role] ?? 0) + 1), a), {});
    console.log(`Sessions: ${JSON.stringify(counts)}. Running ${SECONDS} s (+5 s warm-up), pause between requests: ${THINK_MS ? `up to ${THINK_MS} ms` : 'none'}…`);

    const samples = new Map<string, number[]>();
    const failures: string[] = [];
    const start = performance.now();
    const end = start + WARM_UP_MS + SECONDS * 1000;
    await Promise.all(
      sessions.map(async (s, i) => {
        const pages = PAGES[s.role];
        let step = i; // sessions start at different points of their cycle
        while (performance.now() < end) {
          const op = pages[step++ % pages.length]!;
          const t0 = performance.now();
          let problem: string | null = null;
          try {
            const r = await gql(op, variablesFor(op, s), s.token);
            if (r.status !== 200 || r.body.errors) problem = `${op}: HTTP ${r.status} ${r.body.errors?.[0]?.message ?? ''}`;
          } catch (err) {
            problem = `${op}: ${(err as Error).message}`;
          }
          const t1 = performance.now();
          if (t0 - start >= WARM_UP_MS) {
            if (problem) failures.push(problem);
            else (samples.get(op) ?? samples.set(op, []).get(op)!).push(t1 - t0);
          }
          if (THINK_MS) await new Promise((r) => setTimeout(r, Math.random() * THINK_MS));
        }
      }),
    );

    const pct = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0;
    const row = (name: string, xs: number[]) => {
      const s = [...xs].sort((a, b) => a - b);
      return { query: name, requests: s.length, p50: Math.round(pct(s, 50)), p95: Math.round(pct(s, 95)), p99: Math.round(pct(s, 99)), max: Math.round(s.at(-1) ?? 0) };
    };
    const all = [...samples.values()].flat();
    const rows = [...samples].map(([name, xs]) => row(name, xs)).sort((a, b) => b.p95 - a.p95);
    const overall = row('All', all);
    console.log('\nResponse times in ms (after warm-up):');
    console.table([...rows, overall]);
    console.log(`Throughput: ${Math.round(all.length / SECONDS)} requests/s. Failed requests: ${failures.length}.`);
    if (failures.length) console.log('First failures:', [...new Set(failures)].slice(0, 5));
    const passed = overall.p95 < TARGET_P95_MS && failures.length === 0;
    console.log(passed ? `PASS: 95th percentile ${overall.p95} ms < ${TARGET_P95_MS} ms with ${SESSIONS} sessions.` : `FAIL: 95th percentile ${overall.p95} ms (target < ${TARGET_P95_MS} ms), ${failures.length} failures.`);
    process.exitCode = passed ? 0 : 1;
  } finally {
    server.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error('Load test failed:', err);
  process.exit(1);
});
