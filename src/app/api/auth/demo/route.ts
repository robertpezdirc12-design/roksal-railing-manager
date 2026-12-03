import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authRateLimited } from '@/lib/rate-limit'
import { createSession, jsonError, setSessionCookie, toSessionUser } from '@/lib/auth'
import { writeAudit } from '@/lib/audit'
import { demoVrata } from '@/lib/demo-access'
import { isSameOriginMutation } from '@/lib/csrf'

// /api/auth/demo — demo dostop (route-map izvirnika; zahteva DEMO_ACCESS=on)
// R496: gesla demo računov NI VEČ v odjemalskem svežnju. Odjemalec pozna le
// e-pošto in oznako; sejo odpre strežnik SAM, potem ko preveri stikalo in
// seznam dovoljenih naslovov.
// GET  (javno): { enabled, accounts } — brez gesel; enabled = vrata odprta
// POST (javno): { email } → seja, SAMO za naštete račune in SAMO z vključenim stikalom
// Revizija: LOGIN_DEMO.
// R538: uspešna demo prijava poleg žetona v telesu nastavi TUDI httpOnly
// piškotek `roksal_session` (enako kot navadna prijava).
// R551: DVOJNA VRATA — v produkciji DEMO_ACCESS=on SAMO NE ZADOŠČA več:
// zahteva še DEMO_PROD_KEY = DEMO_PROD_KEY_FRAZA (glej src/lib/demo-access.ts
// za pošteno tabelo stanj). Zavrnjena pot se odzove ENAKO kot izklopljena
// (GET enabled:false, POST 404) — ne razkriva notranjega stanja.

export const dynamic = 'force-dynamic'

/** Fiksni seznam demo računov (ujema prazne baze iz prisma/seed.cjs). */
const DEMO_ACCOUNTS = [
  { email: 'admin@roksal.si', label: 'Administrator', hint: 'Robert Pezdirc' },
  { email: 'vodja@roksal.si', label: 'Vodja', hint: 'Matej Kovač' },
  { email: 'monter@roksal.si', label: 'Monter', hint: 'Luka Novak' },
  { email: 'skladisce@roksal.si', label: 'Skladišče', hint: 'Tomaž Zupan' },
  { email: 'proizvodnja@roksal.si', label: 'Proizvodnja', hint: 'Ana Kos' },
] as const

const DEMO_EMAILS = new Set<string>(DEMO_ACCOUNTS.map((a) => a.email))

function demoEnabled (): boolean {
  // R551: ena vrata v razvoju, dvojni v produkciji (čista logika v lib —
  // testabilna z bun, en vir za route + instrumentation).
  return demoVrata({
    DEMO_ACCESS: process.env.DEMO_ACCESS,
    DEMO_PROD_KEY: process.env.DEMO_PROD_KEY,
    NODE_ENV: process.env.NODE_ENV,
  }).odprt
}

export async function GET () {
  if (!demoEnabled()) return NextResponse.json({ data: { enabled: false, accounts: [] } })
  return NextResponse.json({
    data: { enabled: true, accounts: DEMO_ACCOUNTS.map(({ email, label, hint }) => ({ email, label, hint })) },
  })
}

export async function POST (req: NextRequest) {
  // R583: mutacija z lastnega izvora (CSRF) — tudi demo seja je seja.
  if (!isSameOriginMutation(req)) return jsonError(403, 'Zahteva iz tujega izvora.')
  if (!demoEnabled()) {
    // brez stikala se pot vede, kot da ne obstaja
    return jsonError(404, 'Ni prijave.', 'Demo dostop ni vklopljen (DEMO_ACCESS).')
  }
  if (await authRateLimited(req)) {
    return jsonError(429, 'Preveč poskusov prijave.', 'Počakaj eno minuto in poskusi znova.')
  }

  const body = await req.json().catch(() => null)
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (!DEMO_EMAILS.has(email)) return jsonError(400, 'Račun ni demo račun.')

  const user = await db.user.findUnique({ where: { email } })
  if (!user || !user.active) return jsonError(401, 'Neveljavna prijava.', 'Demo račun ne obstaja ali je onemogočen.')

  const token = await createSession(user.id)
  await writeAudit({
    userId: user.id, action: 'LOGIN_DEMO', entity: 'user', entityId: user.id,
    detail: { note: 'Demo prijava prek /api/auth/demo (DEMO_ACCESS=on)', ip: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null },
  })
  const res = NextResponse.json({ data: { token, user: toSessionUser(user) } })
  setSessionCookie(res, token) // R538: httpOnly piškotek za brskalnik (7 dni, R534)
  return res
}
