import crypto from 'node:crypto';
import { config } from '../config/index.js';
import { logger } from './logger.js';

/**
 * Encryption of message text in the database (AES-256-GCM, key: MESSAGE_ENCRYPTION_KEY).
 * The server holds the key, so a user's chats can be read on any device they sign in to.
 * Stored form: enc:v1:<base64 of iv + tag + ciphertext>. Text without the prefix was saved
 * before this existed and is returned unchanged.
 */
const PREFIX = 'enc:v1:';
const IV_BYTES = 12;
const TAG_BYTES = 16;
const AAD = Buffer.from('vaka-message-v1');

export function sealText(text) {
  if (!text) return text ?? '';
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', config.messageEncryption.key, iv);
  cipher.setAAD(AAD);
  const ciphertext = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64');
}

/** Readable text of a stored value. A value that can't be opened gives '' and logs an error. */
export function openText(stored) {
  if (typeof stored !== 'string' || !stored.startsWith(PREFIX)) return stored;
  try {
    const data = Buffer.from(stored.slice(PREFIX.length), 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', config.messageEncryption.key, data.subarray(0, IV_BYTES));
    decipher.setAAD(AAD);
    decipher.setAuthTag(data.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
    return Buffer.concat([decipher.update(data.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString('utf8');
  } catch {
    logger.error('A stored message could not be decrypted. Is MESSAGE_ENCRYPTION_KEY the right key?');
    return '';
  }
}
