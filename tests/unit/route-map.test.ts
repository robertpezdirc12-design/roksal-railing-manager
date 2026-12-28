import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

// R584: `docs/ROUTE-MAP.md` je edini dokument, po katerem se ravnajo Novi
// sodelavci IN lastnik v težavi (»odprite /login«). Med R584 se je izkazalo, da
// je tabela strani navajala šest poti, ki v App Routerju NE obstajajo — lastnik
// bi po tistih navodilih pristal na 404. Ta test dokument pripne na resnično
// drevo `src/app`, da se to ne ponovi.

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const VIR = readFileSync(join(ROOT, 'docs/ROUTE-MAP.md'), 'utf8')

function routeFiles (dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...routeFiles(p))
    else if (name === 'route.ts') out.push(p)
  }
  return out
}

describe('ROUTE-MAP — dokument se ujema z drevesom aplikacije', () => {
  it('vsaka stran iz tabele obstaja kot src/app/<pot>/page.tsx', () => {
    const odsek = VIR.split('## Strani (App Router)')[1]?.split('\n## ')[0] ?? ''
    // `/_not-found` je interna stran Next.js (nima page.tsx v src/app) — izvzeta
    const poti = [...odsek.matchAll(/^\| `(\/[^`]*)`/gm)]
      .map((m) => m[1]!)
      .filter((p) => p !== '/_not-found')
    expect(poti.length).toBeGreaterThan(2)
    const manjkajo = poti.filter((p) => {
      const cilj = p === '/' ? join(ROOT, 'src/app/page.tsx') : join(ROOT, 'src/app', p, 'page.tsx')
      return !existsSync(cilj)
    })
    expect(manjkajo, `ROUTE-MAP navaja strani brez page.tsx:\n${manjkajo.join('\n')}`).toEqual([])
  })

  it('vsak page.tsx v src/app je v tabeli (razen internih _not-found)', () => {
    const odsek = VIR.split('## Strani (App Router)')[1]?.split('\n## ')[0] ?? ''
    const navedene = new Set(
      [...odsek.matchAll(/^\| `(\/[^`]*)`/gm)].map((m) => m[1]!).filter((p) => p !== '/_not-found')
    )
    const vDrevesu: string[] = []
    const sprehodi = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name)
        if (statSync(p).isDirectory()) { if (name !== 'api') sprehodi(p) }
        else if (name === 'page.tsx') {
          const rel = relative(join(ROOT, 'src/app'), p).replace(/\\/g, '/').replace(/\/page\.tsx$/, '')
          vDrevesu.push(rel === 'page.tsx' ? '/' : `/${rel}`)
        }
      }
    }
    sprehodi(join(ROOT, 'src/app'))
    const nenavedene = vDrevesu.filter((p) => !navedene.has(p))
    expect(nenavedene, `strani brez vrstice v ROUTE-MAP:\n${nenavedene.join('\n')}`).toEqual([])
  })

  it('šteto v naslovu API razdelka ustreza številu route.ts', () => {
    const ujemanje = /## API rute \((\d+)\)/.exec(VIR)
    expect(ujemanje, 'naslov »## API rute (N)« manjka').not.toBeNull()
    const vDrevesu = routeFiles(join(ROOT, 'src/app/api')).length
    expect(Number(ujemanje![1])).toBe(vDrevesu)
  })
})
