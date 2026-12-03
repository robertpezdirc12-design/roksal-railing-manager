// password-hash — R584: zgoščevanje gesel v SAMOSTOJNEM modulu.
//
// ZAKAJ: isto logiko potrebujeta DVE okolji — aplikacija (prijava, nastavitev,
// sprememba gesla, uporabniki) in CLI orodje `scripts/rotate-seed-passwords.mjs`,
// ki teče TAM, KJER JE BAZA (npr. proti Neonu), brez zagona Next.js. Dokler je
// bila logika v `auth.ts`, je vsak tak pripomoček moral znova uganiti format in
// parametre — in format je pogodba: `scrypt:131072:8:1:{sol}:{hash}`.
//
// Modul je ČIST (samo `node:crypto`): brez Prisme, brez `next/*`, zato ga je
// mogoče uvoziti v testih in v skriptih. `auth.ts` ga uvaža in znova izvaža
// (obstoječi klici `hashPassword`/`verifyPassword` iz `@/lib/auth` nespremenjeni).
//
// Format v2: `scrypt:131072:8:1:{sol}:{hash}` (6 delov; sol in hash hex, sol
// brez pik — zato je `split(':')` nedvoumen). Parametri po OWASP: N=2^17.
// Stari format `{sol}:{hash}` (2 dela, N=16384, r=8, p=1 — šibkejši) ostane
// berljiv; ob uspešni prijavi se tiho nadgradi (`passwordNeedsRehash`).
//
// ASINHRONO: N=2^17 zasede ~128 MiB in blokira event loop; sinhroni scrypt bi
// med eno prijavo zamrznil vse sočasne zahteve procesa.

import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import type { ScryptOptions } from 'node:crypto'

/** N=2^17 (OWASP priporočilo za scrypt). */
export const SCRYPT_N = 131_072
export const SCRYPT_R = 8
export const SCRYPT_P = 1
export const SCRYPT_KEYLEN = 64
/** 128*N*r (~128 MiB) presega privzetih 32 MiB Node-ovega maxmem — brez tega scrypt vrže izjemo. */
export const SCRYPT_MAXMEM = 160 * 1024 * 1024

/** Predpona formata v2 — uporablja jo tudi CLI orodje za preverjanje. */
export const SCRYPT_PREFIX = 'scrypt'

const scryptAsync = promisify(scryptCallback) as (
  password: string | Buffer,
  salt: string | Buffer,
  keylen: number,
  options: ScryptOptions
) => Promise<Buffer>

/** Nov hash v formatu v2 z naključno 16-bajtno soljo. */
export async function hashPassword (password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex')
  const hash = await scryptAsync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: SCRYPT_MAXMEM,
  })
  return `${SCRYPT_PREFIX}:${SCRYPT_N}:${SCRYPT_R}:${SCRYPT_P}:${salt}:${hash.toString('hex')}`
}

/**
 * Preveri geslo proti shranjenem hashу (v2 ALI stari format).
 * Primerjava v konstantnem času (`timingSafeEqual`), neveljaven zapis → false.
 */
export async function verifyPassword (password: string, stored: string): Promise<boolean> {
  const parts = stored.split(':')
  let N = 16_384, r = 8, p = 1 // privzeti parametri STAREGA formata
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

/** Ali shranjeni hash zahteva nadgradnjo (stari format ALI N < 2^17)? */
export function passwordNeedsRehash (stored: string): boolean {
  const parts = stored.split(':')
  if (parts.length !== 6 || parts[0] !== SCRYPT_PREFIX) return true
  const N = Number(parts[1])
  return !Number.isInteger(N) || N < SCRYPT_N
}
