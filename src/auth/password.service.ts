import { Injectable } from '@nestjs/common';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

interface ScryptCost {
  N: number;
  r: number;
  p: number;
}

/** N = 2^15, r = 8: about 32 MiB and tens of milliseconds per hash. */
const COST: ScryptCost = { N: 2 ** 15, r: 8, p: 1 };
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;
/** Node's default scrypt memory limit (32 MiB) is exactly what N = 2^15 needs, so raise it. */
const MAX_MEMORY = 64 * 1024 * 1024;

function deriveKey(
  password: string,
  salt: Buffer,
  cost: ScryptCost,
  keyLength: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      keyLength,
      { ...cost, maxmem: MAX_MEMORY },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}

/**
 * Password hashing with scrypt: memory-hard, built into Node, no native add-on.
 * Hashes read `scrypt$N$r$p$salt$key`, so the cost can be raised later without
 * breaking existing hashes.
 */
@Injectable()
export class PasswordService {
  private dummyHash?: Promise<string>;

  async hash(password: string): Promise<string> {
    const salt = randomBytes(SALT_LENGTH);
    const key = await deriveKey(password, salt, COST, KEY_LENGTH);
    return [
      'scrypt',
      COST.N,
      COST.r,
      COST.p,
      salt.toString('base64'),
      key.toString('base64'),
    ].join('$');
  }

  async verify(password: string, stored: string): Promise<boolean> {
    const [scheme, n, r, p, salt, key] = stored.split('$');
    if (scheme !== 'scrypt' || !salt || !key) return false;
    const expected = Buffer.from(key, 'base64');
    try {
      const actual = await deriveKey(
        password,
        Buffer.from(salt, 'base64'),
        { N: Number(n), r: Number(r), p: Number(p) },
        expected.length,
      );
      return timingSafeEqual(actual, expected);
    } catch {
      return false; // malformed cost parameters
    }
  }

  /**
   * Spends as long as a real check, so a login for an unknown email takes as long
   * as one with a wrong password and doesn't reveal which emails have an account.
   */
  async verifyAgainstDummy(password: string): Promise<void> {
    this.dummyHash ??= this.hash(generateDummyPassword());
    await this.verify(password, await this.dummyHash);
  }
}

function generateDummyPassword(): string {
  return randomBytes(16).toString('hex');
}
