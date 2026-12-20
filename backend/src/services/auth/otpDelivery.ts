import { env, isProduction } from '../../config/env.js';
import { logger } from '../../lib/logger.js';

export interface OtpMessage {
  to: string; // email address
  purpose: 'email_verification' | 'phone_verification' | 'login' | 'password_reset';
  code: string;
}

export type OtpSender = (message: OtpMessage) => Promise<void>;

/** Codes "sent" in tests, newest last. Tests read the code from here. */
export const testOutbox: OtpMessage[] = [];

/**
 * Development: prints the code to the server log so you can verify accounts locally.
 * Test: stores it in `testOutbox`. Production: refuses until a real email/SMS provider is
 * configured (none is planned: the prototype runs locally), so codes are never logged in production.
 */
let sender: OtpSender = async (message) => {
  if (env.NODE_ENV === 'test') {
    testOutbox.push(message);
    return;
  }
  if (isProduction) {
    throw new Error('No OTP delivery provider is configured');
  }
  logger.warn({ to: message.to, purpose: message.purpose, devCode: message.code }, 'DEV ONLY: one-time code');
};

export function sendOtp(message: OtpMessage): Promise<void> {
  return sender(message);
}

/** Swap the delivery mechanism (tests, or a real provider later). Returns the previous one. */
export function setOtpSender(next: OtpSender): OtpSender {
  const previous = sender;
  sender = next;
  return previous;
}
