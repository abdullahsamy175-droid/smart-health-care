// App-wide crypto instances, built from validated environment keys.
// Importing this fails fast at startup if the keys are missing, wrong-sized or identical.
import { env } from '../../config/env.js';
import { decodeKey } from '../../lib/crypto.js';
import { createNationalIdCrypto } from './nationalId.js';

export const nationalIdCrypto = createNationalIdCrypto({
  encryptionKey: decodeKey(env.NID_ENC_KEY, 'NID_ENC_KEY'),
  hmacKey: decodeKey(env.NID_HMAC_KEY, 'NID_HMAC_KEY'),
});

export {
  InvalidNationalIdError,
  isValidNationalId,
  maskNationalId,
  normalizeNationalId,
  parseNationalId,
} from './nationalId.js';
export { CryptoError } from '../../lib/crypto.js';
