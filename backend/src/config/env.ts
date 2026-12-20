import { existsSync } from 'node:fs';
import { z } from 'zod';

// Load backend/.env if present (Node 22 built-in; no dotenv dependency).
// Real environment variables always win over the file.
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

/** A base64 string that decodes to exactly 32 bytes (a 256-bit key). */
const key256 = z
  .string()
  .refine((v) => Buffer.from(v, 'base64').length === 32, {
    message: 'must be base64 that decodes to exactly 32 bytes',
  });

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  /** Database connections the API keeps open at most (Phase 6.3 load test: 20 serves 100 sessions). */
  DB_POOL_MAX: z.coerce.number().int().min(2).max(100).default(20),
  /** Proxies in front of the API (load balancer, CDN) whose X-Forwarded-For is trusted. 0 = none. */
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  /** Request rate limits (Phase 6.2). Only the test suites and the end-to-end server turn them off. */
  RATE_LIMITS: z.enum(['on', 'off']).default('on'),

  DATABASE_URL: z
    .string()
    .refine((v) => v.startsWith('postgres://') || v.startsWith('postgresql://'), {
      message: 'must be a postgres:// or postgresql:// URL',
    }),

  // Signing secrets (used from Step 2.4 on).
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
  EMERGENCY_SECRET: z.string().min(32, 'must be at least 32 characters'),

  // National ID protection (used from Step 2.3 on).
  NID_ENC_KEY: key256, // AES-256-GCM key
  NID_HMAC_KEY: key256, // HMAC-SHA256 key for the blind index

  // Authentication and sessions (Step 2.4). Defaults follow the requirements (NFR 3.3.4).
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
  SESSION_IDLE_TIMEOUT_MINUTES: z.coerce.number().int().min(1).max(240).default(30),
  SESSION_ABSOLUTE_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  BCRYPT_COST: z.coerce.number().int().min(4).max(15).default(12),

  // File uploads (Step 2.7). Local disk for now; the folder is git-ignored.
  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(50).default(10),
});

export type Env = z.infer<typeof EnvSchema>;

function loadEnv(): Env {
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    // Print only variable names and reasons, never values.
    const problems = parsed.error.issues
      .map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n');
    console.error(`Invalid environment configuration (check backend/.env):\n${problems}`);
    process.exit(1);
  }
  return parsed.data;
}

export const env = loadEnv();
export const isProduction = env.NODE_ENV === 'production';
