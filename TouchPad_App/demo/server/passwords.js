// Password and code hashing, with Node's own cryptography.

import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

export const SHORTEST = 12;
export const LONGEST = 200;

const derive = promisify(scrypt);
// One of the settings OWASP recommends for scrypt. It uses 64 MB, so guessing stays slow and costly.
const COST = { N: 2 ** 16, r: 8, p: 2, maxmem: 2 ** 27 };
const LENGTH = 32;
// The same password can be typed as different characters on different devices.
const hash = (password, salt) => derive(password.normalize('NFKC'), salt, LENGTH, COST);

export async function hashPassword(password) {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}:${(await hash(password, salt)).toString('base64')}`;
}

/** With no saved hash it does the same work and says no, so the time taken does not show which emails have accounts. */
export async function passwordMatches(password, saved) {
  const [salt, expected] = saved ? saved.split(':').map((part) => Buffer.from(part, 'base64')) : [randomBytes(16), randomBytes(LENGTH)];
  return timingSafeEqual(await hash(password, salt), expected);
}

export const newCode = () => randomBytes(32).toString('hex');
/** Codes are long and random, so a fast hash is enough to make a copy of the database useless for signing in. */
export const hashCode = (code) => createHash('sha256').update(code).digest();
