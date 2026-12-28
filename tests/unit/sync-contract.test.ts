import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// R583 (analiza 2026-12-03): trije dogovori med odjemalcem in strežnikom so
// bili tiho neusklajeni — meja paketa (odjemalec je poslal vse, strežnik
// zavrnil > 50), velikost fotografije (8 MB proti platformskim 4,5 MB) in
// vrste operacij ('playbook-step' je strežnik podpiral, odjemalski tip ne).
// Ti testi berejo OBE strani (TS in ločeno skripto SW) in zahtevajo, da se
// konstante ujemajo — brez baze in brez brskalnika.

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const read = (p: string): string => readFileSync(ROOT + p, 'utf8')

/** Prebere `const IME = <število>` ali `const IME = <a> * <b>` iz datoteke. */
function konstanta (src: string, ime: string): number | null {
  const m = new RegExp(`${ime}\\s*=\\s*([0-9_]+(?:\\s*\\*\\s*[0-9_]+)*)`).exec(src)
  if (!m) return null
  return m[1].split('*').reduce((acc, part) => acc * Number(part.trim().replace(/_/g, '')), 1)
}

const batch = read('src/lib/sync-batch.ts')
const sw = read('public/sw.js')
const syncRoute = read('src/app/api/sync/route.ts')
const offline = read('src/lib/offline.ts')

describe('meje paketa — odjemalec, Service Worker in strežnik', () => {
  it('odjemalec in SW uporabljata ISTI meji (20 operacij / 3 MB)', () => {
    expect(konstanta(batch, 'SYNC_BATCH_MAX_OPS')).toBe(20)
    expect(konstanta(sw, 'SYNC_BATCH_MAX_OPS')).toBe(20)
    expect(konstanta(batch, 'SYNC_BATCH_MAX_BYTES')).toBe(3 * 1024 * 1024)
    expect(konstanta(sw, 'SYNC_BATCH_MAX_BYTES')).toBe(3 * 1024 * 1024)
  })

  it('strežniška trda meja je večja od odjemalske (sicer bi 400 ostal)', () => {
    const streznik = konstanta(syncRoute, 'MAX_OPS')
    expect(streznik).not.toBeNull()
    expect(streznik!).toBeGreaterThan(konstanta(batch, 'SYNC_BATCH_MAX_OPS')!)
  })

  it('fotografija je pod proračunom paketa in pod strežniško mejo', () => {
    const foto = konstanta(batch, 'MAX_PHOTO_BYTES')!
    const streznikFoto = konstanta(syncRoute, 'MAX_PHOTO_BYTES')!
    expect(foto).toBe(3 * 1024 * 1024)
    expect(streznikFoto).toBeGreaterThanOrEqual(foto)
    expect(foto).toBeLessThanOrEqual(konstanta(batch, 'SYNC_BATCH_MAX_BYTES')!)
  })

  it('strežniška meja telesa ostane pod platformskimi 4,5 MB', () => {
    expect(konstanta(syncRoute, 'MAX_BODY_BYTES')!).toBeLessThan(4.5 * 1024 * 1024)
  })
})

describe('vrste operacij — tip, SW in strežnik', () => {
  function vrsteIzTipa (src: string): string[] {
    const blok = /export type OfflineOpKind\s*=([\s\S]*?)\r?\n\r?\n/.exec(src)
    if (!blok) return []
    return [...blok[1].matchAll(/'([a-z-]+)'/g)].map((m) => m[1])
  }

  function vrsteIzStreznika (src: string): string[] {
    const m = /const KINDS = \[([\s\S]*?)\] as const/.exec(src)
    if (!m) return []
    return [...m[1].matchAll(/'([a-z-]+)'/g)].map((x) => x[1])
  }

  it('odjemalski tip pokriva natanko iste vrste kot strežnik', () => {
    const klient = vrsteIzTipa(offline).sort()
    const streznik = vrsteIzStreznika(syncRoute).sort()
    expect(klient.length).toBeGreaterThan(0)
    expect(klient).toEqual(streznik)
  })

  it("'playbook-step' je v obeh (R583: prej samo na strežniku)", () => {
    expect(vrsteIzTipa(offline)).toContain('playbook-step')
    expect(vrsteIzStreznika(syncRoute)).toContain('playbook-step')
  })
})

describe('Service Worker ima zrcaljeno logiko paketov', () => {
  it('swSync uporablja planSyncBatches in ne pošilja vse vrste naenkrat', () => {
    expect(sw).toContain('function planSyncBatches')
    expect(sw).toContain('for (const batch of planSyncBatches(out))')
  })

  it('syncNow uporablja skupni modul (ne lastne kopije)', () => {
    expect(offline).toContain("from '@/lib/sync-batch'")
    expect(offline).toContain('planSyncBatches(out)')
  })
})
