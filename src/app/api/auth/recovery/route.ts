import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { jsonError } from '@/lib/auth'
import { hashPassword } from '@/lib/password-hash'
import { rateLimited, requestIp } from '@/lib/rate-limit'
import { writeAudit } from '@/lib/audit'
import {
  RECOVERY_ENV,
  RECOVERY_MIN_DOLZINA,
  RECOVERY_NAVODILO,
  novoGeslo,
  preveriNovoGeslo,
  recoveryOmogocen,
  zetonSeUjema,
} from '@/lib/admin-recovery'

// /api/auth/recovery — R584: OBVESTILO ZA NUJNO PONASTAVITEV ADMIN GESLA.
//
// POST { token, email, password? } → ponastavi geslo OBSTOJEČEMU adminu (ali
// ustvari prvega admina, če v bazi ni nobenega) in vrne novo geslo ENKRAT.
//
// Zakaj obstaja: gesla javnega semena so v produkciji zavrnjena (R578), zato
// lastnik brez znanega gesla nima poti noter — /api/setup je zaklenjen, ko v
// bazi že je uporabnik. Ta pot je odprta SAMO, če lastnik v okolju nastavi
// ADMIN_RECOVERY_TOKEN (≥24 znakov). Brez njega je odgovor 503 in v produkciji
// ni nobene javne poti do administratorskega računa.
//
// ZAŠČITA: skrivnost v telesu (nikoli v URL — ne sme pristati v dnevnikih
// proxyja), primerjava v konstantnem času, IP tempomat, revizija
// ADMIN_RECOVERY, preklic vseh sej ciljnega računa, `Cache-Control: no-store`.
// CSRF preverjanja tu NI: zahteva ne uporablja piškotne seje, temveč skrivnost,
// ki je cross-site napad ne more poznati; brskalnik pošlje `Origin`, a tudi
// brez njega (curl) mora pot delovati.

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

export async function GET () {
  // Diagnostika brez razkritja skrivnosti: ali je pot sploh odprta.
  return NextResponse.json(
    {
      data: {
        enabled: recoveryOmogocen(),
        hint: recoveryOmogocen()
          ? 'Pošljite POST z { token, email, password? } na to pot.'
          : `Nastavite ${RECOVERY_ENV} (vsaj ${RECOVERY_MIN_DOLZINA} znakov) v okolju strežnika in znova objavite.`,
      },
    },
    { headers: NO_STORE }
  )
}

export async function POST (req: NextRequest) {
  if (!recoveryOmogocen()) {
    return jsonError(
      503,
      'Obnovitev ni omogočena.',
      `V okolju ni nastavljen ${RECOVERY_ENV} (vsaj ${RECOVERY_MIN_DOLZINA} znakov). ` +
        'Nastavite ga v Vercel → Settings → Environment Variables, znova objavite in poskusite.'
    )
  }

  // Tempomat: obnova je redka — 5 poskusov na minuto na IP + globalna zavora.
  // (Ločen predal od prijave, da poskusi obnovitve ne zaklenejo prijave in
  // obratno; tempomat ščiti pred uganjevanjem skrivnosti.)
  if (await rateLimited(`auth:recovery:ip:${requestIp(req)}`, 5)) {
    return jsonError(429, 'Preveč poskusov.', 'Počakaj minuto in poskusi znova.')
  }
  if (await rateLimited('auth:recovery:global', 10)) {
    return jsonError(429, 'Preveč poskusov obnovitve.', 'Poskusi znova pozneje.')
  }

  const body = await req.json().catch(() => null) as
    | { token?: unknown; email?: unknown; password?: unknown }
    | null

  const token = typeof body?.token === 'string' ? body.token : ''
  if (!zetonSeUjema(token, process.env[RECOVERY_ENV])) {
    return jsonError(401, 'Neveljavna skrivnost.', `Preverite ${RECOVERY_ENV} v okolju strežnika.`)
  }

  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonError(400, 'Neveljaven e-poštni naslov.')
  }

  const vnesenoGeslo = typeof body?.password === 'string' && body.password.length > 0 ? body.password : null
  const geslo = vnesenoGeslo ?? novoGeslo()
  const napakaGesla = preveriNovoGeslo(email, geslo)
  if (napakaGesla) return jsonError(400, 'Geslo ni ustrezno.', napakaGesla)

  const obstojec = await db.user.findUnique({ where: { email } })
  const steviloAdminov = await db.user.count({ where: { role: 'ADMIN' } })

  if (obstojec && obstojec.role !== 'ADMIN') {
    return jsonError(
      403,
      'Račun ni administrator.',
      'Obnovitev velja samo za administratorski račun; za ostale uporabnike geslo spremeni admin v aplikaciji.'
    )
  }
  if (!obstojec && steviloAdminov > 0) {
    return jsonError(
      403,
      'Administrator že obstaja.',
      'V bazi je vsaj en admin — obnovitev velja samo zanj. Uporabite e-pošto obstoječega admina.'
    )
  }

  const passwordHash = await hashPassword(geslo)

  const rezultat = await db.$transaction(async (tx) => {
    let userId: string
    let ustvarjen = false
    if (obstojec) {
      await tx.user.update({
        where: { id: obstojec.id },
        data: { passwordHash, failedLoginCount: 0, lockedUntil: null, active: true },
      })
      userId = obstojec.id
    } else {
      const nov = await tx.user.create({
        data: { email, name: 'Administrator', role: 'ADMIN', passwordHash },
      })
      userId = nov.id
      ustvarjen = true
    }
    // geslo se je spremenilo → vse stare seje tega računa prenehajo veljati
    const preklicane = await tx.session.deleteMany({ where: { userId } })
    await writeAudit({
      userId,
      action: 'ADMIN_RECOVERY',
      entity: 'uporabnik',
      entityId: userId,
      detail: { email, ustvarjen, preklicanihSej: preklicane.count },
    }, tx)
    return { preklicane: preklicane.count, ustvarjen }
  })

  return NextResponse.json(
    {
      data: {
        email,
        created: rezultat.ustvarjen,
        sessionsRevoked: rezultat.preklicane,
        // Geslo vrnemo SAMO, kadar ga ni izbral lastnik (sicer ga ta že pozna).
        password: vnesenoGeslo ? undefined : geslo,
        notice: RECOVERY_NAVODILO,
      },
    },
    { headers: NO_STORE }
  )
}
