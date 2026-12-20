/**
 * REST endpoints for file bytes (GraphQL carries only metadata).
 *
 *   POST /api/files?patientId=<id>&category=labs|documents
 *        Body: the raw file. Content-Type: application/pdf, image/png or image/jpeg.
 *        Optional header X-File-Name (URI-encoded). Returns the file's metadata as JSON.
 *   GET  /api/files/<id>   Downloads the file (always as an attachment).
 *
 * Both need "Authorization: Bearer <access token>".
 */
import express, { type Request, type Response, Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { resolveAuth } from '../graphql/context.js';
import { AppError } from '../graphql/errors.js';
import { logger } from '../lib/logger.js';
import { hit } from '../lib/rateLimit.js';
import { type AuthInfo } from '../services/auth/sessions.js';
import { can, type Permission } from '../services/authz/permissions.js';
import { loadActorProfile } from '../services/authz/policy.js';
import { ALLOWED_TYPES, downloadFile, uploadFile } from '../services/files/service.js';
import type { Caller } from '../services/shared/caller.js';

const STATUS: Record<string, number> = {
  BAD_USER_INPUT: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
};

function sendError(res: Response, err: unknown) {
  if (err instanceof AppError) {
    const { code, ...rest } = err.extensions as { code: string };
    res.status(STATUS[code] ?? 400).json({ error: { code, message: err.message, ...rest } });
    return;
  }
  logger.error({ err }, 'File endpoint failed');
  res.status(500).json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'Something went wrong.' } });
}

async function callerFor(req: Request, ...anyOf: Permission[]): Promise<Caller> {
  const { auth, authFailure } = await resolveAuth(req);
  if (!auth) throw new AppError('UNAUTHENTICATED', 'You need to sign in again.', { reason: authFailure ?? 'MISSING_TOKEN' });
  if (anyOf.length && !anyOf.some((p) => can(auth.role, p))) {
    throw new AppError('FORBIDDEN', 'Your role does not allow this action.', { permission: anyOf[0] });
  }
  return {
    actor: await loadActorProfile(auth as AuthInfo),
    meta: { ip: req.ip ?? null, userAgent: req.header('user-agent') ?? null, requestId: req.header('x-request-id') ?? null },
  };
}

const UploadQuery = z.object({
  patientId: z.uuid('Enter a valid patient id.'),
  category: z.enum(['labs', 'documents'], 'category must be labs or documents.'),
});

export function filesRouter(): Router {
  const router = Router();

  router.post(
    '/',
    express.raw({ type: [...ALLOWED_TYPES], limit: `${env.MAX_UPLOAD_MB}mb` }),
    async (req, res) => {
      try {
        const q = UploadQuery.safeParse(req.query);
        if (!q.success) throw new AppError('BAD_USER_INPUT', q.error.issues[0]!.message);
        const type = (req.header('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
        if (!(ALLOWED_TYPES as readonly string[]).includes(type) || !Buffer.isBuffer(req.body)) {
          res.status(415).json({ error: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Send a PDF, PNG or JPEG file as the request body.' } });
          return;
        }
        // Lab files: whoever records lab results; other documents: whoever records visits.
        const caller = await callerFor(req, q.data.category === 'labs' ? 'lab:upload_result' : 'encounter:create');
        const wait = hit('upload', `user:${caller.actor.userId}`);
        if (wait > 0) {
          res.status(429).set('Retry-After', String(wait)).json({ error: { code: 'RATE_LIMITED', message: `Too many uploads. Please wait ${wait} seconds and try again.`, retryAfterSeconds: wait } });
          return;
        }
        let fileName: string | undefined;
        try {
          fileName = req.header('x-file-name') ? decodeURIComponent(req.header('x-file-name')!) : undefined;
        } catch {
          fileName = undefined;
        }
        const f = await uploadFile(caller, { ...q.data, declaredType: type, fileName, bytes: req.body });
        res.status(201).json({
          id: f.id,
          originalName: f.originalName,
          mimeType: f.mimeType,
          sizeBytes: f.sizeBytes,
          category: f.category,
          createdAt: f.createdAt.toISOString(),
          downloadUrl: `/api/files/${f.id}`,
        });
      } catch (err) {
        sendError(res, err);
      }
    },
  );

  router.get('/:id', async (req, res) => {
    try {
      if (!z.uuid().safeParse(req.params.id).success) throw new AppError('NOT_FOUND', 'File was not found.');
      const caller = await callerFor(req);
      const { file, bytes } = await downloadFile(caller, req.params.id);
      res.set({
        'Content-Type': file.mimeType,
        'Content-Length': String(bytes.length),
        'Content-Disposition': `attachment; filename="${file.originalName.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      });
      res.end(bytes);
    } catch (err) {
      sendError(res, err);
    }
  });

  // Body over MAX_UPLOAD_MB and similar parser errors.
  router.use((err: { type?: string; status?: number }, _req: Request, res: Response, _next: unknown) => {
    if (err.type === 'entity.too.large') {
      res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: `Files can be at most ${env.MAX_UPLOAD_MB} MB.` } });
      return;
    }
    sendError(res, err);
  });

  return router;
}
