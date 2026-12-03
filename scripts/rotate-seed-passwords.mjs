#!/usr/bin/env node
// rotate-seed-passwords — R584: ZAMENJAVA GESEL demo računov (in/ali ADMIN-a).
//
// ZAKAJ OBSTAJA: gesla iz javnega semena (prisma/seed.cjs) so javno znana, zato
// jih prijava v PRODUKCIJI ZAVRNE (src/lib/seed-passwords.ts, R578). Posledica
// za lastnika: na produkcijski bazi se z `Admin123!` NI mogoče prijaviti — in ker
// za spremembo gesla v aplikaciji moraš biti prijavljen, je to slepa ulica.
// To orodje jo odpre: nastavi novo geslo NEPOSREDNO v bazi, v formatu, ki ga
// `verifyPassword` (src/lib/password-hash.ts) zagotovo sprejme — in to takoj
// preveri s PRAVO funkcijo aplikacije (glej samopreverjanje spodaj).
//
// UPORABA (gesel ne lepite v javne dnevnike/CI):
//   # 1) vsem OBSTOJEČIM demo računom novo naključno geslo + izpis
//   CONFIRM=YES DATABASE_URL='postgresql://…neon…' node scripts/rotate-seed-passwords.mjs
//
//   # 2) samo ADMIN, z lastnim geslom
//   CONFIRM=YES DATABASE_URL='…' node scripts/rotate-seed-passwords.mjs --email admin@roksal.si --password 'MojeNovoGeslo123!'
//
//   # 3) ADMIN, geslo naj se ustvari (bolje: brez zapisa v zgodovini lupine)
//   CONFIRM=YES DATABASE_URL='…' node scripts/rotate-seed-passwords.mjs --email admin@roksal.si --generate
//
//   # 4) ADMIN še ne obstaja (prazna baza) → ustvari ga
//   CONFIRM=YES DATABASE_URL='…' node scripts/rotate-seed-passwords.mjs --email admin@roksal.si --create-admin
//
// VARNOST: potrebuje `CONFIRM=YES` (proti pomoti), zavrne `file:` URL (SQLite iz
// obdobja pred R464), zavrne gesla iz javnega semena in prekratka gesla, po
// zapisu vsak hash PREVERI z `verifyPassword` in ob neujemanju vrne neuspeh.
// Prekliče tudi zaklep računa in VSE seje tega uporabnika (geslo se je menjalo).

import { randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { hashPassword, verifyPassword, SCRYPT_N, SCRYPT_PREFIX } from './password-hash.mjs'
import { preveriNovoGeslo } from './seed-passwords.mjs'

const require = createRequire(import.meta.url)

/** Demo računi iz prisma/seed.cjs — vloga in ime sta del pogodbe semena. */
const DEMO_RACUNI = [
  { email: 'admin@roksal.si', role: 'ADMIN', name: 'Robert Pezdirc' },
  { email: 'vodja@roksal.si', role: 'VODJA', name: 'Matej Kovač' },
  { email: 'monter@roksal.si', role: 'MONTER', name: 'Luka Novak' },
  { email: 'skladisce@roksal.si', role: 'SKLADISCE', name: 'Tomaž Zupan' },
  { email: 'proizvodnja@roksal.si', role: 'PROIZVODNJA', name: 'Ana Kos' },
]

/** Znaki brez dvoumnosti (0/O, 1/l/I) — geslo bo prepisano tudi ročno. */
const ALFABETA = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'

/** Naključno geslo: 16 znakov + zagotovljeni razredi + berljiv predpona/sufiks. */
export function novGeslo (dolzina = 16) {
  const bajti = randomBytes(dolzina)
  let osnova = ''
  for (const b of bajti) osnova += ALFABETA[b % ALFABETA.length]
  return `Rk-${osnova}-${randomBytes(2).toString('hex')}9`
}

function argumenti (argv) {
  const out = { email: null, password: null, generate: false, createAdmin: false, help: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--email') out.email = argv[++i] ?? null
    else if (a === '--password') out.password = argv[++i] ?? null
    else if (a === '--generate') out.generate = true
    else if (a === '--create-admin') out.createAdmin = true
    else if (a === '--help' || a === '-h') out.help = true
    else if (a.startsWith('--')) {
      console.error(`[gesla] neznana možnost: ${a} (glej --help)`)
      process.exit(2)
    }
  }
  return out
}

function usage () {
  console.log(`Uporaba:
  CONFIRM=YES DATABASE_URL='postgresql://…' node scripts/rotate-seed-passwords.mjs
      → vsem OBSTOJEČIM demo računom nastavi novo naključno geslo in jih izpiše

  … --email admin@roksal.si --password 'NovoGeslo123!'
      → enemu računu nastavi podano geslo (račun mora obstajati)

  … --email admin@roksal.si --generate
      → enemu računu nastavi naključno geslo in ga izpiše

  … --email admin@roksal.si --create-admin [--generate]
      → če račun ne obstaja, ga ustvari z vlogo ADMIN

Vsak zapisan hash se takoj preveri z verifyPassword — orodje ne more "uspešno"
zapisati gesla, ki se ne bi dalo prijaviti.`)
}

/** Sestavi seznam ciljev glede na argumente; ob napaki vrne opis. */
function sestaviCilje (args) {
  if (!args.email) {
    return { cilji: DEMO_RACUNI.map((r) => ({ ...r, geslo: novGeslo(), ustvari: false })) }
  }
  const email = args.email.trim().toLowerCase()
  if (!email.includes('@')) return { napaka: `neveljaven --email: ${args.email}` }
  if (!args.password && !args.generate && !args.createAdmin) {
    return { napaka: 'ob --email podajte --password, --generate ali --create-admin' }
  }
  if (args.password && args.generate) {
    return { napaka: '--password in --generate se izključujeta' }
  }
  const geslo = args.password ?? novGeslo()
  const napaka = preveriNovoGeslo(email, geslo)
  if (napaka) return { napaka }
  return {
    cilji: [{ email, role: 'ADMIN', name: 'Administrator', geslo, ustvari: args.createAdmin || Boolean(args.password) || args.generate }],
  }
}

async function main () {
  const args = argumenti(process.argv.slice(2))
  if (args.help) { usage(); return 0 }

  if (process.env.CONFIRM !== 'YES') {
    console.error('[gesla] ZAVRNJENO: manjka izrecna potrditev.')
    console.error('  ↳ Orodje SPREMENI prijavne podatke v bazi — to ni branje.')
    console.error('  ↳ Če je to zavedna odločitev: CONFIRM=YES … (glej --help)')
    return 2
  }

  const url = process.env.DATABASE_URL_UNPOOLED?.trim() || process.env.DATABASE_URL?.trim() || ''
  if (!url) {
    console.error('[gesla] Manjka DATABASE_URL (ali DATABASE_URL_UNPOOLED).')
    console.error('  ↳ Vrednost je v Vercel → Project → Settings → Environment Variables.')
    return 2
  }
  if (url.startsWith('file:')) {
    console.error('[gesla] ZAVRNJENO: `file:` URL je SQLite iz obdobja pred R464 — shema je PostgreSQL.')
    return 2
  }

  const { cilji, napaka } = sestaviCilje(args)
  if (napaka) { console.error(`[gesla] ${napaka}`); return 2 }

  const { PrismaClient } = require('@prisma/client')
  const db = new PrismaClient({ log: ['error'] })

  const opravljeno = []
  try {
    for (const cilj of cilji) {
      const obstojec = await db.user.findUnique({ where: { email: cilj.email } })

      if (!obstojec && !cilj.ustvari) {
        opravljeno.push({ ...cilj, dejanje: 'preskočeno (račun ne obstaja)', seje: 0 })
        continue
      }

      const passwordHash = await hashPassword(cilj.geslo)

      // ── SAMOPREVERJANJE: hash mora prestati PRAVO preverjanje aplikacije ──
      if (!passwordHash.startsWith(`${SCRYPT_PREFIX}:${SCRYPT_N}:`)) {
        throw new Error(`napačen format hasha za ${cilj.email}`)
      }
      if (!await verifyPassword(cilj.geslo, passwordHash)) {
        throw new Error(`samopreverjanje gesla ni uspelo za ${cilj.email}`)
      }

      if (obstojec) {
        await db.user.update({
          where: { id: obstojec.id },
          data: {
            passwordHash,
            // zaklep mora pasti, sicer pravilno geslo še vedno vrne 423
            failedLoginCount: 0,
            lockedUntil: null,
            active: true,
          },
        })
        // vse obstoječe seje tega uporabnika prekliči (geslo se je spremenilo)
        const preklicane = await db.session.deleteMany({ where: { userId: obstojec.id } })
        opravljeno.push({ ...cilj, dejanje: 'posodobljeno', seje: preklicane.count })
      } else {
        await db.user.create({
          data: { email: cilj.email, name: cilj.name, role: cilj.role, passwordHash },
        })
        opravljeno.push({ ...cilj, dejanje: 'USTVARJENO', seje: 0 })
      }
    }

    console.log('\n════ ZAMENJAVA GESEL — KONČANO ════')
    for (const r of opravljeno) {
      if (r.dejanje.startsWith('preskočeno')) {
        console.log(`  – ${r.email}: ${r.dejanje}`)
        continue
      }
      console.log(`  ✓ ${r.email} (${r.role}): ${r.dejanje}, preklicanih sej: ${r.seje}`)
      console.log(`      geslo: ${r.geslo}`)
    }
    const neuspesnih = opravljeno.filter((r) => r.dejanje === 'preskočeno (račun ne obstaja)').length
    console.log('\n  ⚠ Gesla so prikazana SAMO TU. Shranite jih v upravitelj gesel in počistite terminalsko zgodovino.')
    console.log('  ⚠ Po tej menjavi odstranite ALLOW_PUBLIC_SEED_PASSWORDS iz Vercel okolja (ni več potreben).')
    console.log('  ⚠ Prijava: https://<vaša-domena>/login — npr. admin@roksal.si z zgornjim geslom.')
    if (neuspesnih > 0) {
      console.log(`  ℹ ${neuspesnih} demo računov v bazi ne obstaja (baza ni bila semena) — za prvega admina uporabite --email … --create-admin.`)
    }
    return 0
  } finally {
    await db.$disconnect().catch(() => {})
  }
}

// Sklop: če datoteko kdo uvozi (npr. test), naj se `main` NE izvede samodejno.
const neposredniZagon = process.argv[1] && import.meta.url === `file://${process.argv[1]}`
if (neposredniZagon) {
  main()
    .then((koda) => process.exit(typeof koda === 'number' ? koda : 0))
    .catch((err) => {
      console.error('[gesla] NAPAKA:', err instanceof Error ? err.message : String(err))
      process.exit(1)
    })
}
