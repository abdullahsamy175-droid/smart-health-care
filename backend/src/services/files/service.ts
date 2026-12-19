/**
 * Patient files (lab PDFs, scans). Bytes on local disk under UPLOAD_DIR; metadata in `files`.
 * Access follows the file's record category (labs or documents) through the consent policy,
 * exactly like the matching section of the record. Every upload and download is audited.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { env } from '../../config/env.js';
import { db } from '../../db/client.js';
import { files, patients } from '../../db/schema/index.js';
import { AppError, badInput } from '../../graphql/errors.js';
import { sha256Hex } from '../../lib/crypto.js';
import { requirePatientAccess } from '../authz/policy.js';
import { audit, type Caller } from '../shared/caller.js';
import { notFound } from '../shared/validation.js';

export const ALLOWED_TYPES = ['application/pdf', 'image/png', 'image/jpeg'] as const;
export type AllowedType = (typeof ALLOWED_TYPES)[number];
export type FileCategory = 'labs' | 'documents';

const root = () => path.resolve(env.UPLOAD_DIR);

/** What the bytes really are, from their first bytes (never trust the declared type alone). */
export function sniffType(buf: Buffer): AllowedType | null {
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  return null;
}

/** A safe display name: no folders, no control characters, at most 200 characters. */
export function safeFileName(name: string | undefined, type: AllowedType): string {
  const ext = { 'application/pdf': '.pdf', 'image/png': '.png', 'image/jpeg': '.jpg' }[type];
  let n = (name ?? '').split(/[\\/]/).pop() ?? '';
  n = n.replace(/[\u0000-\u001f\u007f"<>|:*?]/g, '').trim().slice(0, 200);
  return n || `upload${ext}`;
}

export async function uploadFile(
  caller: Caller,
  input: { patientId: string; category: FileCategory; declaredType: string; fileName?: string; bytes: Buffer },
) {
  if (input.bytes.length === 0) throw badInput('The file is empty.', 'file');
  const actual = sniffType(input.bytes);
  if (!actual) throw badInput('Only PDF, PNG and JPEG files are accepted.', 'file');
  if (actual !== input.declaredType) throw badInput(`The file is not a ${input.declaredType} file.`, 'file');

  const basis = await requirePatientAccess(caller.actor, input.patientId, input.category, 'write');
  const [p] = await db.select({ id: patients.id }).from(patients).where(eq(patients.id, input.patientId));
  if (!p) throw notFound('Patient');

  const now = new Date();
  const storageKey = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}`;
  const fullPath = path.join(root(), storageKey);
  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, input.bytes, { flag: 'wx' });
  try {
    return await db.transaction(async (tx) => {
      const [f] = await tx
        .insert(files)
        .values({
          storageKey,
          originalName: safeFileName(input.fileName, actual),
          mimeType: actual,
          sizeBytes: input.bytes.length,
          sha256: sha256Hex(input.bytes),
          category: input.category,
          patientId: input.patientId,
          uploadedBy: caller.actor.userId,
        })
        .returning();
      await audit(tx, caller, {
        action: 'create',
        entityType: 'file',
        entityId: f!.id,
        patientId: input.patientId,
        details: { section: input.category, basis, mimeType: actual, sizeBytes: input.bytes.length },
      });
      return f!;
    });
  } catch (err) {
    await unlink(fullPath).catch(() => {}); // no orphan bytes without a row
    throw err;
  }
}

export async function downloadFile(caller: Caller, fileId: string) {
  const [f] = await db.select().from(files).where(eq(files.id, fileId));
  if (!f || !f.patientId) throw notFound('File');
  const category = f.category as FileCategory;
  const basis = await requirePatientAccess(caller.actor, f.patientId, category, 'read');
  const bytes = await readFile(path.join(root(), f.storageKey)).catch(() => null);
  if (!bytes) throw notFound('File');
  if (sha256Hex(bytes) !== f.sha256) {
    throw new AppError('CONFLICT', 'The stored file failed its integrity check.', { reason: 'FILE_CORRUPTED' });
  }
  await audit(db, caller, {
    action: 'read',
    entityType: 'file',
    entityId: f.id,
    patientId: f.patientId,
    details: { section: category, basis },
  });
  return { file: f, bytes };
}
