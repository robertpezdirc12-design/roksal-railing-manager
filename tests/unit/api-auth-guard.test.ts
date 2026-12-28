import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

// R583 (analiza 2026-12-03, P1-4): v repozitoriju NI `src/middleware.ts`, zato
// je vsaka API ruta odgovorna sama za svoja vrata. 200 datotek pomeni 200
// priložnosti, da nova ruta pozabi `requirePermission` — in to se ne vidi v
// nobenem obstoječem testu. Ta test je "middleware v testu": vsaka ruta mora
// bodisi VSEBOVATI preverjanje (seja/ pravica/ cron/ javni žeton) bodisi biti
// IZRECNO na seznamu javnih poti z obrazložitvijo.
//
// Če test pade, ko dodaš ruto: dodaj vrata (requirePermission) ali vpiši ruto v
// PUBLIC_ROUTES z razlogom. Oboje je zavestna odločitev — to je namen.

const ROOT = fileURLToPath(new URL('../../', import.meta.url))

/** Javne poti (brez seje) — vsaka z RAZLOGOM, zakaj je varna. */
const PUBLIC_ROUTES: Record<string, string> = {
  'src/app/api/auth/login/route.ts': 'prijava — poverilnice so telo zahteve (tempomat po IP + zaklep računa)',
  'src/app/api/auth/demo/route.ts': 'demo prijava — dvojna vrata (DEMO_ACCESS + DEMO_PROD_KEY) + tempomat',
  'src/app/api/setup/route.ts': 'prva namestitev — atomarni prevzem + tempomat + samo ko ni uporabnikov',
  'src/app/api/auth/recovery/route.ts': 'R584 obnovitev admin gesla — skrivnost ADMIN_RECOVERY_TOKEN (≥24 znakov, konstantni čas) v telesu, brez nje 503, tempomat',
  'src/app/api/csp-report/route.ts': 'CSP poročilo pošlje brskalnik sam; tempomat 30/min + samo 3 varna polja',
  'src/app/api/health/route.ts': 'zdravje za nadzornike (samo SELECT 1)',
  'src/app/api/public/health/route.ts': 'javno zdravje za relejni pas in nadzornike',
  'src/app/api/public/version/route.ts': 'javna različica builda (brez notranjih podatkov)',
}

/** Dokazi avtentikacije/avtorizacije, ki jih mora imeti vsaka NE-javna ruta. */
const AUTH_MARKERS = [
  'requirePermission', // pravica (RBAC)
  'getSessionUser', // seja
  'isCronRequest', // Vercel cron (CRON_SECRET)
  'portalLink', // javni žeton portala stranke
  'reviewLink', // javni žeton pregleda
  'vizLink', // javni žeton vizualizatorja
  'shareToken', // javni žeton meritve
]

function routeFiles (dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...routeFiles(p))
    else if (name === 'route.ts') out.push(p)
  }
  return out
}

const files = routeFiles(join(ROOT, 'src/app/api'))
  .map((p) => relative(ROOT, p).replace(/\\/g, '/'))
  .sort()

describe('API vrata — vsaka ruta ima avtentikacijo ali izrecno javno pot', () => {
  it('najde vse rute (200+)', () => {
    expect(files.length).toBeGreaterThanOrEqual(150)
  })

  it('vsaka ruta vsebuje dokaz avtentikacije ali je na seznamu javnih', () => {
    const brez: string[] = []
    for (const rel of files) {
      if (PUBLIC_ROUTES[rel]) continue
      const src = readFileSync(join(ROOT, rel), 'utf8')
      if (!AUTH_MARKERS.some((m) => src.includes(m))) brez.push(rel)
    }
    expect(brez, `Rute brez vrat (dodaj requirePermission ali vpiši v PUBLIC_ROUTES):\n${brez.join('\n')}`).toEqual([])
  })

  it('seznam javnih poti ne vsebuje zastarelih vnosov', () => {
    const zastarele = Object.keys(PUBLIC_ROUTES).filter((rel) => !files.includes(rel))
    expect(zastarele, `V PUBLIC_ROUTES so poti, ki ne obstajajo več:\n${zastarele.join('\n')}`).toEqual([])
  })

  it('vsak javni vnos ima obrazložitev', () => {
    for (const [rel, razlog] of Object.entries(PUBLIC_ROUTES)) {
      expect(razlog.length, `javna pot brez razloga: ${rel}`).toBeGreaterThan(10)
    }
  })

  it('mutacijske javne poti imajo tempomat (rate limit)', () => {
    // javne POST poti so edine, ki lahko ustvarijo stanje brez seje
    for (const rel of Object.keys(PUBLIC_ROUTES)) {
      const src = readFileSync(join(ROOT, rel), 'utf8')
      if (!/export async function POST/.test(src)) continue
      expect(/rateLimited|authRateLimited/.test(src), `${rel}: javni POST brez tempomata`).toBe(true)
    }
  })
})
