import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { requestIp } from '../../src/lib/client-ip'

// R585: od te funkcije visi, ali tempomat in zaklep po IP štejeta PRAVEGA
// odjemalca. Če bi kdo spet vzel prvi člen `x-forwarded-for`, bi napadalec z
// lastno glavo dobil vsak poskus nov »IP« → tempomat 30/min ne bi veljal.

const req = (glave: Record<string, string>) => ({
  headers: { get: (n: string) => glave[n.toLowerCase()] ?? null },
})

describe('client-ip — IP odjemalca za tempomat', () => {
  it('uporabi x-real-ip, ki ga postavi rob (odjemalec ga ne more nastaviti)', () => {
    expect(requestIp(req({ 'x-real-ip': '203.0.113.7' }))).toBe('203.0.113.7')
    expect(requestIp(req({ 'x-real-ip': '  203.0.113.7  ' }))).toBe('203.0.113.7')
  })

  it('x-real-ip ima prednost pred ponarejeno glavo x-forwarded-for', () => {
    // odjemalec pošlje "1.2.3.4", rob doda svoj (zadnji) vnos
    expect(requestIp(req({ 'x-real-ip': '198.51.100.9', 'x-forwarded-for': '1.2.3.4, 198.51.100.9' })))
      .toBe('198.51.100.9')
  })

  it('brez x-real-ip vzame ZADNJI člen x-forwarded-for, ne prvega', () => {
    expect(requestIp(req({ 'x-forwarded-for': '10.0.0.1, 198.51.100.9' }))).toBe('198.51.100.9')
    expect(requestIp(req({ 'x-forwarded-for': '1.2.3.4, 5.6.7.8, 198.51.100.9' }))).toBe('198.51.100.9')
  })

  it('en sam člen x-forwarded-for sprejme (razvoj brez posrednika)', () => {
    expect(requestIp(req({ 'x-forwarded-for': '192.0.2.1' }))).toBe('192.0.2.1')
  })

  it('robne vrednosti: prazno, vejice, presledki → nikoli prazen niz', () => {
    expect(requestIp(req({}))).toBe('neznano')
    expect(requestIp(req({ 'x-forwarded-for': '   ' }))).toBe('neznano')
    expect(requestIp(req({ 'x-forwarded-for': ' , , ' }))).toBe('neznano')
    expect(requestIp(req({ 'x-real-ip': '   ' }))).toBe('neznano')
    expect(requestIp(req({ 'x-forwarded-for': '1.2.3.4,' }))).toBe('1.2.3.4')
  })

  it('ne zaupa prvemu členu: menjava glave ne ustvari novega »IP-ja«', () => {
    // isti resnični odjemalec, trikrat drugače ponarejena glava
    const a = requestIp(req({ 'x-forwarded-for': '1.1.1.1, 198.51.100.9' }))
    const b = requestIp(req({ 'x-forwarded-for': '2.2.2.2, 198.51.100.9' }))
    const c = requestIp(req({ 'x-forwarded-for': '3.3.3.3, 198.51.100.9' }))
    expect(new Set([a, b, c]).size).toBe(1)
    expect(a).toBe('198.51.100.9')
  })
})

describe('client-ip — vgrajena v tempomat (brez regresije)', () => {
  it('rate-limit.ts uporablja čisti modul in ga znova izvaža', () => {
    const vir = readFileSync(new URL('../../src/lib/rate-limit.ts', import.meta.url), 'utf8')
    expect(vir).toContain("export { requestIp } from './client-ip'")
    expect(vir).toContain('authRateLimited')
    // stara (ponarejljiva) logika se ne sme vrniti
    expect(vir).not.toContain("split(',')[0]")
  })

  it('demo prijava v revizijo ne zapiše ponarejenega prvega člena', () => {
    const vir = readFileSync(new URL('../../src/app/api/auth/demo/route.ts', import.meta.url), 'utf8')
    expect(vir).not.toContain("x-forwarded-for')?.split(',')[0]")
  })
})
