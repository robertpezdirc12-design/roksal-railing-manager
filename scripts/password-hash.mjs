// password-hash.mjs — R584: zgoščevanje gesel za CLI orodja (plain ESM).
//
// ZRCALO `src/lib/password-hash.ts`. Zakaj ne kar uvoz TS datoteke? Ker to
// orodje teče z `node` na lastnikovem stroju, kjer različica Node-a ne zna
// uvažati `.ts` (stripping tipov je eksperimentalen do Node 23). Dve kopiji
// istega formata sta tvegani — zato ju varuje test
// `tests/unit/password-hash.test.ts`: konstante morajo biti enake, hash iz TEGA
// modula mora prestati `verifyPassword` iz `src/lib/password-hash.ts` in obratno.
//
// Format: `scrypt:131072:8:1:{sol}:{hash}` (v2) ali `{sol}:{hash}` (stari).
// Parametri: N=2^17 (OWASP), r=8, p=1, keylen=64, maxmem=160 MiB.

import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

export const SCRYPT_N = 131_072
export const SCRYPT_R = 8
export const SCRYPT_P = 1
export const SCRYPT_KEYLEN = 64
export const SCRYPT_MAXMEM = 160 * 1024 * 1024
export const SCRYPT_PREFIX = 'scrypt'

const scryptAsync = promisify(scryptCallback)

export async function hashPassword (password) {
  const salt = randomBytes(16).toString('hex')
  const hash = await scryptAsync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: SCRYPT_MAXMEM,
  })
  return `${SCRYPT_PREFIX}:${SCRYPT_N}:${SCRYPT_R}:${SCRYPT_P}:${salt}:${hash.toString('hex')}`
}

export async function verifyPassword (password, stored) {
  const parts = String(stored).split(':')
  let N = 16_384
  let r = 8
  let p = 1
  let salt = ''
  let hash = ''
  if (parts.length === 6 && parts[0] === SCRYPT_PREFIX) {
    N = Number(parts[1]); r = Number(parts[2]); p = Number(parts[3])
    salt = parts[4]; hash = parts[5]
    if (!Number.isInteger(N) || N <= 0 || !Number.isInteger(r) || r <= 0 || !Number.isInteger(p) || p <= 0) return false
  } else if (parts.length === 2) {
    salt = parts[0]; hash = parts[1]
  } else {
    return false
  }
  if (!salt || !hash) return false
  const test = await scryptAsync(password, salt, SCRYPT_KEYLEN, { N, r, p, maxmem: SCRYPT_MAXMEM })
  const orig = Buffer.from(hash, 'hex')
  return test.length === orig.length && timingSafeEqual(test, orig)
}
