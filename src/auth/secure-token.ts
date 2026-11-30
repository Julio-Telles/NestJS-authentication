import { createHash, randomBytes } from 'node:crypto';

/** A random, URL-safe token (256 bits) for refresh tokens and reset links. */
export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Tokens are stored as SHA-256 hashes, so a leaked database doesn't hand out working
 * tokens. A fast hash is enough here: the tokens are random, not guessable passwords.
 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
