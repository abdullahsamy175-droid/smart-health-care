import { timestamp } from 'drizzle-orm/pg-core';

/**
 * One clock (Phase 6): rows the app inserts are stamped with the API server's time, the same clock
 * the services and the consent checks use. The SQL default (now()) only covers rows written by hand.
 */
export const serverNow = () => new Date();

/** created_at / updated_at for mutable tables. updated_at is set by Drizzle on every update. */
export const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow().$defaultFn(serverNow),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$defaultFn(serverNow)
    .$onUpdate(serverNow),
};

export const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow().$defaultFn(serverNow);
export const tstz = () => timestamp({ withTimezone: true });
