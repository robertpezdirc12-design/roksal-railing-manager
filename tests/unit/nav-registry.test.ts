import { describe, it, expect } from 'vitest'
import { SECTIONS, sectionForTab, tabById, tabVisible } from '../../src/lib/nav-registry'
import { PERMISSIONS } from '../../src/lib/permissions-core'

// R583 (analiza 2026-12-03, P1): nav-registry je v komentarjih trdil „42
// zavihkov v 11 sekcijah“, dejstvo pa je 5 sekcij. Tip SectionId je našteval
// 6 sekcij, ki ne obstajajo več. Ti testi so pogodba med tipom, podatki in
// dokumentacijo — ob vsaki novi sekciji/zavihku padejo, če se ne uskladijo.

describe('nav-registry — skladnost sekcij', () => {
  it('ima natanko 5 sekcij (konsolidacija R544) in mobilna vrstica jih prenese', () => {
    expect(SECTIONS).toHaveLength(5)
    // mobilna vrstica ima 5 stolpcev (grid-cols-5); več bi zahtevalo gumb „Več“
    expect(SECTIONS.length).toBeLessThanOrEqual(5)
  })

  it('id-ji sekcij so unikatni in v pričakovanem vrstnem redu', () => {
    expect(SECTIONS.map((s) => s.id)).toEqual(['danes', 'projekti', 'operativa', 'skladisce', 'profil'])
    expect(new Set(SECTIONS.map((s) => s.id)).size).toBe(SECTIONS.length)
  })

  it('vsaka sekcija ima vsaj en zavihek in neprazno oznako', () => {
    for (const s of SECTIONS) {
      expect(s.tabs.length).toBeGreaterThan(0)
      expect(s.label.trim().length).toBeGreaterThan(0)
    }
  })
})

describe('nav-registry — zavihki', () => {
  it('42 zavihkov, vsi id-ji unikatni', () => {
    const vsi = SECTIONS.flatMap((s) => s.tabs)
    expect(vsi).toHaveLength(42)
    expect(new Set(vsi.map((t) => t.id)).size).toBe(42)
  })

  it('vsak gate je veljavna pravica ali null', () => {
    const veljavne = new Set<string>(PERMISSIONS)
    for (const t of SECTIONS.flatMap((s) => s.tabs)) {
      if (t.gate !== null) expect(veljavne.has(t.gate)).toBe(true)
    }
  })

  it('vsak zavihek je dosegljiv prek sectionForTab in tabById', () => {
    for (const s of SECTIONS) {
      for (const t of s.tabs) {
        expect(sectionForTab(t.id)?.id).toBe(s.id)
        expect(tabById(t.id)?.id).toBe(t.id)
      }
    }
  })

  it('noben zavihek ni v dveh sekcijah', () => {
    const ids = SECTIONS.flatMap((s) => s.tabs.map((t) => t.id))
    expect(ids.length).toBe(new Set(ids).size)
  })
})

describe('nav-registry — vidnost po pravicah', () => {
  it('zavihki brez vrat so vidni vedno', () => {
    const brez = SECTIONS.flatMap((s) => s.tabs).filter((t) => t.gate === null)
    expect(brez.length).toBeGreaterThan(0)
    for (const t of brez) expect(tabVisible([], t)).toBe(true)
  })

  it('zavihek z vrati je brez pravice skrit', () => {
    const zVrati = SECTIONS.flatMap((s) => s.tabs).find((t) => t.gate !== null)!
    expect(tabVisible([], zVrati)).toBe(false)
    expect(tabVisible([zVrati.gate!], zVrati)).toBe(true)
  })

  it('noben uporabnik ne vidi več kot 42 zavihkov', () => {
    for (const s of SECTIONS) {
      const vidni = s.tabs.filter((t) => tabVisible(PERMISSIONS as unknown as string[], t))
      expect(vidni.length).toBeLessThanOrEqual(42)
    }
  })
})
