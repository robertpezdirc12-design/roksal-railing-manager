import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { isSameOriginMutation } from '../../src/lib/csrf'

// R583: seja živi v piškotku SameSite=Lax, kar pokrije cross-site POST, NE
// pokrije pa poddomen, razširitev in prihodnjih sprememb. Mutacije zato
// zahtevajo še ujemajoč `Origin`. Pravilo mora ostati fail-closed za brskalnik
// in neškodljivo za programske kliente (curl/testi ne pošiljajo Origin).

interface FakeReq {
  method: string
  url: string
  headers: { get (name: string): string | null }
}

function req (method: string, headers: Record<string, string> = {}, url = 'https://roksal.si/api/projects'): FakeReq {
  const h = new Headers(headers)
  return { method, url, headers: { get: (n: string) => h.get(n) } }
}

describe('isSameOriginMutation — bralne zahteve', () => {
  it('GET/HEAD/OPTIONS so dovoljeni tudi s tujega izvora', () => {
    for (const m of ['GET', 'HEAD', 'OPTIONS']) {
      expect(isSameOriginMutation(req(m, { origin: 'https://evil.example' }) as never)).toBe(true)
    }
  })
})

describe('isSameOriginMutation — mutacije', () => {
  it('ista domena (Origin = Host) je dovoljena', () => {
    expect(isSameOriginMutation(req('POST', { origin: 'https://roksal.si', host: 'roksal.si' }) as never)).toBe(true)
  })

  it('tuja domena je zavrnjena', () => {
    expect(isSameOriginMutation(req('POST', { origin: 'https://evil.example', host: 'roksal.si' }) as never)).toBe(false)
  })

  it('poddomena ni ista domena', () => {
    expect(isSameOriginMutation(req('POST', { origin: 'https://napad.roksal.si', host: 'roksal.si' }) as never)).toBe(false)
  })

  it('Sec-Fetch-Site: cross-site je zavrnjen tudi brez Origin', () => {
    expect(isSameOriginMutation(req('POST', { 'sec-fetch-site': 'cross-site', host: 'roksal.si' }) as never)).toBe(false)
  })

  it('izvor "null" (sandbox iframe/file://) je zavrnjen', () => {
    expect(isSameOriginMutation(req('POST', { origin: 'null', host: 'roksal.si' }) as never)).toBe(false)
  })

  it('programski klient brez Origin je dovoljen (curl, testi, cron)', () => {
    expect(isSameOriginMutation(req('POST', { host: 'roksal.si' }) as never)).toBe(true)
  })

  it('X-Forwarded-Host šteje kot lasten gostitelj (proxy/preview)', () => {
    expect(isSameOriginMutation(req('POST', {
      origin: 'https://3000-peskovnik.e2b.app',
      host: 'localhost:81',
      'x-forwarded-host': '3000-peskovnik.e2b.app',
    }) as never)).toBe(true)
  })

  it('neveljaven Origin je zavrnjen (fail-closed)', () => {
    expect(isSameOriginMutation(req('POST', { origin: 'ni-url', host: 'roksal.si' }) as never)).toBe(false)
  })

  it('velja za vse mutacijske metode', () => {
    for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect(isSameOriginMutation(req(m, { origin: 'https://evil.example', host: 'roksal.si' }) as never)).toBe(false)
    }
  })
})


// R583: pokritost je STRUKTURNA — preverjanje je v getSessionUser, zato ga
// dobi vsaka avtentificirana pot (tudi tiste, ki ne kličejo requirePermission).
describe('csrf — centralna pokritost v auth.ts', () => {
  const auth = readFileSync(fileURLToPath(new URL('../../src/lib/auth.ts', import.meta.url)), 'utf8')

  it('getSessionUser preveri izvor (mutacije iz tujega izvora → brez seje)', () => {
    const telo = /export async function getSessionUser[\s\S]*?\n}/.exec(auth)?.[0] ?? ''
    expect(telo).toContain('isSameOriginMutation(req)')
  })

  it('requirePermission ohrani lastno preverjanje (odgovor 403 z obrazložitvijo)', () => {
    const telo = /export async function requirePermission[\s\S]*?\n}/.exec(auth)?.[0] ?? ''
    expect(telo).toContain('isSameOriginMutation(req)')
  })
})
