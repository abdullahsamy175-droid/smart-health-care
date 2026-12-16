import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import type { Logger } from 'pino';
import { db, type Db } from '../db/client.js';
import { logger } from '../lib/logger.js';

/** Per-request context available to every resolver. Auth fields arrive in Step 2.4. */
export interface GraphQLContext {
  requestId: string;
  db: Db;
  log: Logger;
}

export async function buildContext({ req }: { req: Request }): Promise<GraphQLContext> {
  const incoming = req.header('x-request-id');
  const requestId = incoming && /^[\w-]{1,64}$/.test(incoming) ? incoming : randomUUID();
  return {
    requestId,
    db,
    log: logger.child({ requestId }),
  };
}
