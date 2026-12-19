import { z } from 'zod';
import { AppError, badInput } from '../../graphql/errors.js';

/** Parses input with zod; the first problem becomes a BAD_USER_INPUT error naming the field. */
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    throw badInput(issue.message, issue.path.map(String).join('.'));
  }
  return parsed.data;
}

export const notFound = (what: string) => new AppError('NOT_FOUND', `${what} was not found.`);
export const conflict = (message: string, extra: Record<string, unknown> = {}) => new AppError('CONFLICT', message, extra);

const pgCode = (err: unknown): string | undefined => {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code ?? e?.cause?.code;
};
export const isUniqueViolation = (err: unknown) => pgCode(err) === '23505';

// ── Reusable field schemas ────────────────────────────────────────────────
export const uuid = (label = 'id') => z.uuid(`Enter a valid ${label}.`);
export const text = (max: number, label: string) =>
  z.string().trim().min(1, `${label} is required.`).max(max, `${label} must be at most ${max} characters.`);
export const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters.`)
    .nullish()
    .transform((v) => (v ? v : null));
export const phone = z
  .string()
  .trim()
  .regex(/^\+?\d{8,15}$/, 'Enter a valid phone number.')
  .nullish()
  .transform((v) => v ?? null);
/** ISO date-time string → Date. */
export const dateTime = (label: string) =>
  z.iso.datetime({ offset: true, message: `${label} must be an ISO date-time.` }).transform((v) => new Date(v));
export const isoDate = (label: string) => z.iso.date(`${label} must be a date (YYYY-MM-DD).`);
export const paging = z.object({
  limit: z.number().int().min(1).max(200).default(50),
  offset: z.number().int().min(0).default(0),
});
