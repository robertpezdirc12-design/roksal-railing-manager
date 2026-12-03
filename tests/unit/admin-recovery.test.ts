import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  RECOVERY_ENV,
  RECOVERY_MIN_DOLZINA,
  novoGeslo,
  preveriNovoGeslo,
  recoveryOmogocen,
  zetonSeUjema,
} from '../../src/lib/admin-recovery'

// R584: pot do prvega admina v produkciji. Testi pokrijejo VARNOSTNO mejo
// (kdo sme noter) in ne le srečne poti — napačno odprta pot bi pomenila
// prevzem admina na javnem naslovu.

const DOVOLJ_DOLG = 'a'.repeat(RECOVERY_MIN_DOLZINA)

describe('admin-recovery — ali je pot odprta', () => {
  it('brez skrivnosti je pot ZAPRTA (fail-closed)', () => {
    expect(recoveryOmogocen({})).toBe(false)
    expect(recoveryOmogocen({ [RECOVERY_ENV]: '' })).toBe(false)
    expect(recoveryOmogocen({ [RECOVERY_ENV]: '            ' })).toBe(false)
  })

  it('prekratka skrivnost ne odpre poti', () => {
    expect(recoveryOmogocen({ [RECOVERY_ENV]: 'kratko' })).toBe(false)
    expect(recoveryOmogocen({ [RECOVERY_ENV]: 'a'.repeat(RECOVERY_MIN_DOLZINA - 1) })).toBe(false)
  })

  it('dovolj dolga skrivnost pot odpre', () => {
    expect(recoveryOmogocen({ [RECOVERY_ENV]: DOVOLJ_DOLG })).toBe(true)
  })
})

describe('admin-recovery — primerjava skrivnosti', () => {
  it('sprejme točno skrivnost, zavrne vse drugo', () => {
    expect(zetonSeUjema(DOVOLJ_DOLG, DOVOLJ_DOLG)).toBe(true)
    expect(zetonSeUjema(`${DOVOLJ_DOLG}x`, DOVOLJ_DOLG)).toBe(false)
    expect(zetonSeUjema(DOVOLJ_DOLG.slice(1), DOVOLJ_DOLG)).toBe(false)
    expect(zetonSeUjema(DOVOLJ_DOLG.toUpperCase(), DOVOLJ_DOLG)).toBe(false)
    expect(zetonSeUjema('', DOVOLJ_DOLG)).toBe(false)
  })

  it('brez nastavljene ali prekratke skrivnosti ne ujema NIKOLI', () => {
    expect(zetonSeUjema('', undefined)).toBe(false)
    expect(zetonSeUjema(DOVOLJ_DOLG, undefined)).toBe(false)
    expect(zetonSeUjema('', '')).toBe(false)
    expect(zetonSeUjema('kratko', 'kratko')).toBe(false) // krajše od praga
  })
})

describe('admin-recovery — politika novega gesla', () => {
  it('zavrne gesla iz javnega semena (sicer bi prijava spet padla)', () => {
    const pari = [
      ['admin@roksal.si', 'Admin123!'],
      ['vodja@roksal.si', 'Vodja123!'],
      ['monter@roksal.si', 'Monter123!'],
      ['skladisce@roksal.si', 'Skladisce123!'],
      ['proizvodnja@roksal.si', 'Proizvodnja123!'],
    ]
    for (const [email, geslo] of pari) {
      expect(preveriNovoGeslo(email, geslo)).toMatch(/javnega demo semena/)
    }
    // javno geslo drugega računa ni "javno geslo TEGA računa" — a ker je
    // geslo še vedno javno znano, ga prijava zavrne le za svoj par; zato
    // orodje odsvetuje VSA seed gesla pri katerem koli računu.
    expect(preveriNovoGeslo('admin@roksal.si', 'Admin123!')).not.toBeNull()
  })

  it('zavrne prekratka, predolga in gesla brez črke/številke', () => {
    expect(preveriNovoGeslo('admin@roksal.si', 'kratko')).toMatch(/vsaj 8 znakov/)
    expect(preveriNovoGeslo('admin@roksal.si', 'a'.repeat(201))).toMatch(/predolgo/)
    expect(preveriNovoGeslo('admin@roksal.si', '12345678')).toMatch(/črko/)
    expect(preveriNovoGeslo('admin@roksal.si', 'abcdefgh')).toMatch(/številko/)
    expect(preveriNovoGeslo('admin@roksal.si', undefined)).toMatch(/vsaj 8 znakov/)
  })

  it('sprejme zgledno geslo', () => {
    expect(preveriNovoGeslo('admin@roksal.si', 'Rok2026-Railing!')).toBeNull()
  })

  it('novoGeslo() je naključno, dolgo in prestane politiko', () => {
    const a = novoGeslo()
    const b = novoGeslo()
    expect(a).not.toBe(b)
    expect(a.length).toBeGreaterThanOrEqual(20)
    expect(a).toMatch(/[A-Z]/)
    expect(a).toMatch(/[a-z]/)
    expect(a).toMatch(/[0-9]/)
    expect(preveriNovoGeslo('admin@roksal.si', a)).toBeNull()
  })
})

describe('admin-recovery — modul mora delovati tudi v instrumentation', () => {
  const vir = readFileSync(new URL('../../src/lib/admin-recovery.ts', import.meta.url), 'utf8')

  it('nima uvozov prek aliasa @/ (instrumentation teče izven app kompilacije)', () => {
    expect(vir).not.toMatch(/from '@\//)
    expect(vir).toContain("from './seed-passwords'")
  })
})

describe('admin-recovery — pogodba poti /api/auth/recovery', () => {
  const vir = readFileSync(new URL('../../src/app/api/auth/recovery/route.ts', import.meta.url), 'utf8')

  it('brez skrivnosti vrne 503 (ne 500 in ne tihega uspeha)', () => {
    expect(vir).toContain('if (!recoveryOmogocen())')
    expect(vir).toContain('503')
  })

  it('skrivnost primerja v konstantnem času in je nikoli ne zapiše v dnevnik', () => {
    expect(vir).toContain('zetonSeUjema(')
    expect(vir).not.toMatch(/console\.log\([^)]*token/)
    expect(vir).not.toMatch(/searchParams\.get\('token'\)/)
  })

  it('prekliče seje, počisti zaklep in zapiše revizijo ADMIN_RECOVERY', () => {
    expect(vir).toContain('session.deleteMany')
    expect(vir).toContain('lockedUntil: null')
    expect(vir).toContain('failedLoginCount: 0')
    expect(vir).toContain("action: 'ADMIN_RECOVERY'")
  })

  it('ne more ponastaviti gesla ne-adminu ali ustvariti drugega admina', () => {
    expect(vir).toContain("obstojec.role !== 'ADMIN'")
    expect(vir).toContain('steviloAdminov > 0')
  })

  it('odgovor ni predpomniljiv (geslo v telesu!)', () => {
    expect(vir).toContain('no-store')
  })
})
