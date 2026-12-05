import { randomBytes } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { argon2id, hash, verify } from 'argon2';

/**
 * argon2id with OWASP's first recommended profile (19 MiB memory, 2 iterations, 1 lane): strong
 * against GPU cracking while keeping a login well under a serverless function's budget.
 */
export const ARGON2_OPTIONS = {
  type: argon2id,
  memoryCost: 19 * 1024,
  timeCost: 2,
  parallelism: 1,
} as const;

/** Hashes and verifies passwords. The only place that knows the hashing algorithm. */
@Injectable()
export class PasswordHasher {
  private dummyHash: Promise<string> | undefined;

  hash(password: string): Promise<string> {
    return hash(password, ARGON2_OPTIONS);
  }

  /**
   * Checks a password against a stored hash. Never throws for a malformed hash: a corrupt row
   * must fail the login, not crash it with a 500.
   */
  async verify(passwordHash: string, password: string): Promise<boolean> {
    try {
      return await verify(passwordHash, password);
    } catch {
      return false;
    }
  }

  /**
   * Burns the same CPU/memory as a real verification, for logins with an unknown email.
   *
   * Threat: account enumeration by timing. Without it, "no such user" answers in ~1 ms and
   * "wrong password" in ~50 ms, telling an attacker which emails are registered.
   */
  async verifyDummy(password: string): Promise<false> {
    this.dummyHash ??= this.hash(randomBytes(32).toString('base64url'));
    await this.verify(await this.dummyHash, password);
    return false;
  }
}
