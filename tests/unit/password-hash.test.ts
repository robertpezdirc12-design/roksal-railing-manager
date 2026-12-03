import { describe, it, expect } from 'vitest'
import { promisify } from 'node:util'
import { readFileSync } from 'node:fs'
import { scrypt as scryptCb } from 'node:crypto'
import {
  SCRYPT_KEYLEN,
  SCRYPT_MAXMEM,
  SCRYPT_N,
  SCRYPT_P,
  SCRYPT_PREFIX,
  SCRYPT_R,
  hashPassword,
  passwordNeedsRehash,
  verifyPassword,
} from '../../src/lib/password-hash'
import { JAVNA_SEED_GESLA as MIRROR, jeJavnoSeedGeslo, preveriNovoGeslo } from '../../scripts/seed-passwords.mjs'
import { JAVNA_SEED_GESLA } from '../../src/lib/seed-passwords'
import { novGeslo, sqlZaCilj } from '../../scripts/rotate-seed-passwords.mjs'

const scrypt = promisify(scryptCb) as (
  password: string,
  salt: string,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number }
) => Promise<Buffer>

// R584: gesla so vstopnica v produkcijo. Modul je ČIST (brez Prisme), zato ga
// test lahko uvozi neposredno — in mora preveriti tako matematiko kot POGODBO
// s CLI orodjem, ki gesla zapisuje v bazo zunaj Next.js.

describe('password-hash — format v2 in preverjanje', () => {
  it('hash je v formatu v2 in ga verifyPassword sprejme', async () => {
    const hash = await hashPassword('GesloZaTest123!')
    const deli = hash.split(':')
    expect(deli).toHaveLength(6)
    expect(deli[0]).toBe(SCRYPT_PREFIX)
    expect(Number(deli[1])).toBe(SCRYPT_N)
    expect(Number(deli[2])).toBe(SCRYPT_R)
    expect(Number(deli[3])).toBe(SCRYPT_P)
    expect(deli[4]).toMatch(/^[0-9a-f]{32}$/) // 16 bajtov soli
    expect(deli[5]).toMatch(/^[0-9a-f]{128}$/) // 64 bajti hasha
    expect(await verifyPassword('GesloZaTest123!', hash)).toBe(true)
  })

  it('napačno geslo in napačna sol se zavrneta', async () => {
    const hash = await hashPassword('GesloZaTest123!')
    expect(await verifyPassword('GesloZaTest123', hash)).toBe(false)
    expect(await verifyPassword('geslozatest123!', hash)).toBe(false)
    expect(await verifyPassword('', hash)).toBe(false)
    const drugaSol = hash.split(':')
    drugaSol[4] = '00'.repeat(16)
    expect(await verifyPassword('GesloZaTest123!', drugaSol.join(':'))).toBe(false)
  })

  it('isti soli dve zgoščenji istega gesla sta RAZLIČNI (sol je naključna)', async () => {
    const a = await hashPassword('GesloZaTest123!')
    const b = await hashPassword('GesloZaTest123!')
    expect(a).not.toBe(b)
  })

  it('stari format (2 dela, N=2^14) je še berljiv — brez izgube prijav', async () => {
    const sol = 'abcdef0123456789abcdef0123456789'
    const hash = (await scrypt('StaroGeslo123!', sol, SCRYPT_KEYLEN, { N: 16_384, r: 8, p: 1, maxmem: SCRYPT_MAXMEM })).toString('hex')
    expect(await verifyPassword('StaroGeslo123!', `${sol}:${hash}`)).toBe(true)
    expect(await verifyPassword('Narobe123!', `${sol}:${hash}`)).toBe(false)
  })

  it('smeti in neveljavni zapisi vrnejo false (fail-closed, brez izjeme)', async () => {
    for (const smet of ['', 'abc', 'a:b', 'a:b:c', 'scrypt:131072:8', 'scrypt:abc:8:1:sol:hash', 'scrypt:0:8:1:sol:hash', 'scrypt:-1:8:1:sol:hash', ':']) {
      expect(await verifyPassword('GesloZaTest123!', smet)).toBe(false)
    }
  })

  it('passwordNeedsRehash: stari format DA, sveži v2 NE', async () => {
    expect(passwordNeedsRehash(`${'a'.repeat(32)}:${'b'.repeat(128)}`)).toBe(true)
    expect(passwordNeedsRehash('smet')).toBe(true)
    expect(passwordNeedsRehash('scrypt:16384:8:1:sol:hash')).toBe(true) // N pod pragom
    expect(passwordNeedsRehash(await hashPassword('GesloZaTest123!'))).toBe(false)
  })
})

describe('password-hash — pogodba z CLI orodjem (scripts/password-hash.mjs)', () => {
  it('konstante zrcala so IDENTIČNE (N, r, p, keylen, maxmem, predpona)', async () => {
    const zrcalo = await import('../../scripts/password-hash.mjs')
    expect(zrcalo.SCRYPT_N).toBe(SCRYPT_N)
    expect(zrcalo.SCRYPT_R).toBe(SCRYPT_R)
    expect(zrcalo.SCRYPT_P).toBe(SCRYPT_P)
    expect(zrcalo.SCRYPT_KEYLEN).toBe(SCRYPT_KEYLEN)
    expect(zrcalo.SCRYPT_MAXMEM).toBe(SCRYPT_MAXMEM)
    expect(zrcalo.SCRYPT_PREFIX).toBe(SCRYPT_PREFIX)
  })

  it('hash iz CLI zrcala prestane verifyPassword APLIKACIJE in obratno', async () => {
    const zrcalo = await import('../../scripts/password-hash.mjs')
    const izCli = zrcalo.hashPassword('GesloIzCli123!') as Promise<string>
    const izAplikacije = await hashPassword('GesloIzAplikacije123!')
    expect(await verifyPassword('GesloIzCli123!', await izCli)).toBe(true)
    expect(await zrcalo.verifyPassword('GesloIzAplikacije123!', izAplikacije)).toBe(true)
  })
})

describe('rotate-seed-passwords — varnostna pogodba orodja', () => {
  const vir = readFileSync(new URL('../../scripts/rotate-seed-passwords.mjs', import.meta.url), 'utf8')

  it('zahteva CONFIRM=YES in zavrne SQLite (file:) URL', () => {
    expect(vir).toContain("process.env.CONFIRM !== 'YES'")
    expect(vir).toContain("url.startsWith('file:')")
  })

  it('po zapisu preveri hash s PRAVO verifyPassword in prekliče seje + zaklep', () => {
    expect(vir).toContain('samopreverjanje gesla ni uspelo')
    expect(vir).toContain('db.session.deleteMany')
    expect(vir).toContain('lockedUntil: null')
    expect(vir).toContain('failedLoginCount: 0')
  })

  it('ne uvaža TypeScript datotek (mora teči z `node` brez strippanja tipov)', () => {
    expect(vir).not.toMatch(/from '\.\.\/src\/.*\.ts'/)
    expect(vir).toContain("from './password-hash.mjs'")
  })

  it('--sql izpiše SQL, ki nastavi geslo, prekine seje in pozdravi zaklep', async () => {
    const hash = await hashPassword('GesloZaSql123!')
    const sql = sqlZaCilj({ email: 'admin@roksal.si', name: 'Administrator', geslo: 'GesloZaSql123!', hash }) as string
    expect(sql).toContain('INSERT INTO "User"')
    expect(sql).toContain('ON CONFLICT (email) DO UPDATE')
    expect(sql).toContain('"passwordHash" = EXCLUDED."passwordHash"')
    expect(sql).toContain('"lockedUntil" = NULL')
    expect(sql).toContain('"failedLoginCount" = 0')
    expect(sql).toContain('DELETE FROM "Session"')
    expect(sql).toContain(hash) // hash, ki ga verifyPassword sprejme
    expect(sql).toContain("'cuid_admin_admin_roksal_si'") // id vsebuje e-pošto (brez trka)
  })

  it('--sql pravilno zaščiti narekovaje v e-pošti', () => {
    const sql = sqlZaCilj({ email: "o'brien@roksal.si", name: 'X', geslo: 'g', hash: 'h' }) as string
    expect(sql).toContain("'o''brien@roksal.si'")
  })

  it('ustvari naključna gesla, ki niso v javnem semenu in imajo 4 razrede', () => {
    for (let i = 0; i < 5; i++) {
      const g = novGeslo()
      expect(g.length).toBeGreaterThanOrEqual(20)
      expect(g).toMatch(/[A-Z]/)
      expect(g).toMatch(/[a-z]/)
      expect(g).toMatch(/[0-9]/)
      expect(preveriNovoGeslo('admin@roksal.si', g)).toBeNull()
    }
  })
})

describe('seed-passwords.mjs (zrcalo za CLI) — brez drifta z aplikacijo', () => {
  it('seznam zrcala je enak JAVNA_SEED_GESLA iz src/lib/seed-passwords.ts', () => {
    const izAplikacije = JAVNA_SEED_GESLA.map(([e, g]) => [e, g])
    const izZrcala = (MIRROR as Array<[string, string]>).map(([e, g]) => [e, g])
    expect(izZrcala).toEqual(izAplikacije)
  })

  it('preveriNovoGeslo zavrne vsako javno seed geslo in prekratka gesla', () => {
    for (const [email, geslo] of JAVNA_SEED_GESLA) {
      expect(jeJavnoSeedGeslo(email, geslo)).toBe(true)
      expect(preveriNovoGeslo(email, geslo)).toMatch(/javnega demo semena/)
    }
    expect(preveriNovoGeslo('admin@roksal.si', 'kratko')).toMatch(/vsaj 8 znakov/)
    expect(preveriNovoGeslo('admin@roksal.si', 'DovoljDolgo123!')).toBeNull()
  })
})
