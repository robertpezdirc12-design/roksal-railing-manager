import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { SETUP_ENV, setupZetonUstreza, setupZetonZahtevan } from '../../src/lib/setup-gate'

// R585: dokumentacija (ENV-VARS, README, SECRETS) je trdila, da /api/setup
// zahteva ROKSAL_SETUP_TOKEN — koda ga ni preverjala. Ob prazni bazi je torej
// prvi obiskovalec postal administrator. Ti testi zaklenejo pogodbo:
// nastavljen žeton = obvezen, nenastavljen = razvojno vedenje.

const ZETON = 'test-setup-token-0123456789abcdef'

describe('setup-gate — žeton za prvo namestitev', () => {
  it('brez žetona v okolju ostane vedenje kot prej (razvoj)', () => {
    expect(setupZetonUstreza({}, [null, undefined, ''])).toBe(true)
    expect(setupZetonUstreza({ [SETUP_ENV]: '' }, [null])).toBe(true)
    expect(setupZetonUstreza({ [SETUP_ENV]: '   ' }, [])).toBe(true)
    expect(setupZetonZahtevan({})).toBe(false)
  })

  it('z nastavljenim žetonom zahteva ujemanje (glava ali telo)', () => {
    const env = { [SETUP_ENV]: ZETON }
    expect(setupZetonZahtevan(env)).toBe(true)
    expect(setupZetonUstreza(env, [ZETON])).toBe(true) // glava x-setup-token
    expect(setupZetonUstreza(env, [null, ZETON, null])).toBe(true) // telo
    expect(setupZetonUstreza(env, [`  ${ZETON}  `])).toBe(true) // obrezani presledki
  })

  it('napačen, prazen ali manjkajoč žeton je zavrnjen', () => {
    const env = { [SETUP_ENV]: ZETON }
    expect(setupZetonUstreza(env, [null, undefined, ''])).toBe(false)
    expect(setupZetonUstreza(env, ['napacno'])).toBe(false)
    expect(setupZetonUstreza(env, [ZETON.slice(0, -1)])).toBe(false) // skoraj pravi
    expect(setupZetonUstreza(env, [`${ZETON}x`])).toBe(false) // predolg
  })

  it('kratek žeton v okolju se ne obnaša kot "ni nastavljen"', () => {
    // Kratka vrednost je še vedno zahteva po ujemanju — nikoli tiho fail-open.
    const env = { [SETUP_ENV]: 'abc' }
    expect(setupZetonZahtevan(env)).toBe(true)
    expect(setupZetonUstreza(env, ['abc'])).toBe(false) // zetonSeUjema zahteva ≥24 znakov
    expect(setupZetonUstreza(env, [''])).toBe(false)
  })
})

describe('setup-gate — vgrajen v pot /api/setup (brez regresije)', () => {
  it('route preveri žeton in ga omeni v odgovoru', () => {
    const vir = readFileSync(new URL('../../src/app/api/setup/route.ts', import.meta.url), 'utf8')
    expect(vir).toContain('setupZetonUstreza(process.env')
    expect(vir).toContain("SETUP_HEADER")
    expect(vir).toContain('401')
  })
})
