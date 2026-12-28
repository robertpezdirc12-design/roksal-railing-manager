import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// R583 (analiza 2026-12-03, P1-8): Vercel cron teče enkrat dnevno, retryji
// obvestil/webhookov pa imajo smisel pri 15 minutah. Da to ne ostane tiho,
// GET /api/jobs/run zdaj podpira `?job=<ključ>` (z CRON_SECRET) — zunanji
// razporejevalnik lahko retryje poganja pogosteje brez spremembe gostovanja.
//
// Test bere IZVORNO KODO (ne uvaža jobs.ts): `src/lib/jobs.ts` ob uvozu
// ustvari PrismaClient, ta pa v okolju brez `prisma generate` vrže napako.
// Statična pogodba je tu dovolj — varuje seznam, ne izvajanje.

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const jobsSrc = readFileSync(ROOT + 'src/lib/jobs.ts', 'utf8')
const route = readFileSync(ROOT + 'src/app/api/jobs/run/route.ts', 'utf8')
const vercel = JSON.parse(readFileSync(ROOT + 'vercel.json', 'utf8')) as {
  crons?: { path: string; schedule: string }[]
}

/** `job: 'x'` vnosi v JOB_DEFS (definicije opravil). */
const JOB_KEYS = [...jobsSrc.matchAll(/\{\s*job:\s*'([a-z-]+)'/g)].map((m) => m[1])

/** Vsebina `CRON_JOB_KEYS = ['a', 'b', …]`. */
const CRON_KEYS = (() => {
  const m = /CRON_JOB_KEYS\s*=\s*\[([\s\S]*?)\]/.exec(jobsSrc)
  if (!m) return []
  return [...m[1].matchAll(/'([a-z-]+)'/g)].map((x) => x[1])
})()

describe('cron — dovoljena opravila', () => {
  it('definicije opravil so prebrane (varovalo pred praznim testom)', () => {
    expect(JOB_KEYS.length).toBeGreaterThanOrEqual(6)
    expect(CRON_KEYS.length).toBeGreaterThanOrEqual(5)
  })

  it('vsak cron ključ je definirano opravilo', () => {
    for (const key of CRON_KEYS) expect(JOB_KEYS, key).toContain(key)
  })

  it('cron NE zažene varnostne kopije (potrebuje tar/openssl/GitLab žeton)', () => {
    expect(CRON_KEYS).not.toContain('varnostna-kopija')
    expect(JOB_KEYS).toContain('varnostna-kopija')
  })

  it('ključi so unikatni in brez praznih vrednosti', () => {
    expect(new Set(CRON_KEYS).size).toBe(CRON_KEYS.length)
    expect(CRON_KEYS.every((k) => k.trim().length > 0)).toBe(true)
  })

  it('retry opravili sta v cronu (zamuda je dokumentirana, ne skrita)', () => {
    expect(CRON_KEYS).toContain('obvestila-retry')
    expect(CRON_KEYS).toContain('webhook-retry')
  })
})

describe('cron — vstopna točka', () => {
  it('GET zahteva CRON_SECRET (fail-closed)', () => {
    expect(route).toContain('isCronRequest(req)')
  })

  it('GET podpira ?job= in zavrne neznan ključ (400)', () => {
    expect(route).toContain("searchParams.get('job')")
    expect(route).toContain('!CRON_JOB_KEYS.includes(only)')
  })

  it('vercel.json kaže na /api/jobs/run z veljavnim razporedom', () => {
    expect(vercel.crons?.length).toBeGreaterThan(0)
    const cron = vercel.crons![0]
    expect(cron.path).toBe('/api/jobs/run')
    // 5 polj (min ura dan mesec dan-tedna) — dnevni razpored je pričakovan
    expect(cron.schedule.trim().split(/\s+/)).toHaveLength(5)
  })
})
