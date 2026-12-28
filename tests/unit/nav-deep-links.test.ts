import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SECTIONS, sectionForTab } from '../../src/lib/nav-registry'

// R585: globinski skoki (iskanje, opomniki, poročila …) ciljajo par
// `section` + `tab`. Ker je tip `SectionId` union, TypeScript ujame NAPAČNO
// sekcijo, ne pa tudi para, ki v tej sekciji ne obstaja: `{ section: 'skladisce',
// tab: 'servis' }` se prevede brez napake, uporabnik pa pristane na zavihku, ki
// ga v tej sekciji ni (prazna stran). Ta test pare pripne na SECTIONS.

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const VELJAVNI = new Map(SECTIONS.map((s) => [s.id as string, new Set(s.tabs.map((t) => t.id))]))

function datoteke (dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) datoteke(p, out)
    else if (/\.(ts|tsx)$/.test(name)) out.push(p)
  }
  return out
}

const datotekeSrc = datoteke(join(ROOT, 'src'))

describe('globinske povezave — section + tab morata obstajati', () => {
  it('vsak par `section: …, tab: …` v src/ je veljaven', () => {
    const napake: string[] = []
    for (const p of datotekeSrc) {
      const txt = readFileSync(p, 'utf8')
      for (const m of txt.matchAll(/section:\s*'([a-z0-9-]+)'\s*,\s*tab:\s*'([a-z0-9-]+)'/g)) {
        const [, section, tab] = m
        const zavihki = VELJAVNI.get(section!)
        const vrstica = txt.slice(0, m.index).split('\n').length
        if (!zavihki) napake.push(`${relative(ROOT, p)}:${vrstica} — neznana sekcija '${section}'`)
        else if (!zavihki.has(tab!)) {
          napake.push(
            `${relative(ROOT, p)}:${vrstica} — zavihek '${tab}' ne obstaja v sekciji '${section}' ` +
              `(veljavni: ${[...zavihki].join(', ')})`
          )
        }
      }
    }
    expect(napake, `Neveljavne globinske povezave:\n${napake.join('\n')}`).toEqual([])
  })

  it('sectionForTab vrne obstoječo sekcijo za vsak zavihek', () => {
    for (const s of SECTIONS) {
      for (const t of s.tabs) {
        const najdena = sectionForTab(t.id)
        expect(najdena, `zavihek '${t.id}' ni dosegljiv prek sectionForTab`).toBeTruthy()
        expect(VELJAVNI.get(najdena!.id)?.has(t.id)).toBe(true)
      }
    }
  })

  it('targetTab (project-progress) kaže na obstoječ zavihek', () => {
    // Cilji iz faze projekta: `targetTab: 'material-v5'` itd.
    const txt = readFileSync(join(ROOT, 'src/lib/project-progress.ts'), 'utf8')
    const vsi = new Set(SECTIONS.flatMap((s) => s.tabs.map((t) => t.id)))
    const slabi = [...txt.matchAll(/targetTab:\s*'([a-z0-9-]+)'/g)]
      .map((m) => m[1]!)
      .filter((id) => !vsi.has(id))
    expect(slabi, `project-progress kaže na neobstoječe zavihke: ${slabi.join(', ')}`).toEqual([])
  })

  it('tabId (smart-guide-registry) kaže na obstoječ zavihek', () => {
    const txt = readFileSync(join(ROOT, 'src/lib/smart-guide-registry.ts'), 'utf8')
    const vsi = new Set(SECTIONS.flatMap((s) => s.tabs.map((t) => t.id)))
    const slabi = [...txt.matchAll(/tabId:\s*'([a-z0-9-]+)'/g)]
      .map((m) => m[1]!)
      .filter((id) => !vsi.has(id))
    expect(slabi, `vodena navodila kažejo na neobstoječe zavihke: ${slabi.join(', ')}`).toEqual([])
  })

  it('id-ji zavihkov so unikatni po celotni navigaciji', () => {
    const videti = new Set<string>()
    for (const s of SECTIONS) {
      for (const t of s.tabs) {
        expect(videti.has(t.id), `podvojen id zavihka: ${t.id}`).toBe(false)
        videti.add(t.id)
      }
    }
  })
})
