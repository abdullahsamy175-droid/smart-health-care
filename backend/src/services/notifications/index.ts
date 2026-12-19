import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { db, type DbOrTx } from '../../db/client.js';
import { notifications } from '../../db/schema/index.js';

type NotificationType = (typeof notifications.type.enumValues)[number];

/**
 * In-app notification. `data` holds ids for deep links only, never patient identifiers.
 * Written in the caller's transaction so it exists only if the action committed.
 */
export async function notify(
  tx: DbOrTx,
  userId: string | null | undefined,
  n: { type: NotificationType; title: string; body: string; data?: Record<string, unknown> },
): Promise<void> {
  if (!userId) return; // e.g. a patient registered at a hospital who has no account yet
  await tx.insert(notifications).values({ userId, type: n.type, title: n.title, body: n.body, data: n.data ?? null });
}

export function listNotifications(userId: string, opts: { unreadOnly: boolean; limit: number; offset: number }) {
  return db
    .select()
    .from(notifications)
    .where(and(eq(notifications.userId, userId), opts.unreadOnly ? isNull(notifications.readAt) : undefined))
    .orderBy(desc(notifications.createdAt))
    .limit(opts.limit)
    .offset(opts.offset);
}

/** Marks the user's own notifications read; ids that aren't theirs are ignored. Returns how many changed. */
export async function markRead(userId: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const rows = await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, userId), inArray(notifications.id, ids), isNull(notifications.readAt)))
    .returning({ id: notifications.id });
  return rows.length;
}
