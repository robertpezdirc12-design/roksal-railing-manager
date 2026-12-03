// admin-recovery — R584: POMOČ, KO V PRODUKCIJI NI MOGOČA NOBENA PRIJAVA.
//
// TEŽAVA, ki jo rešuje: gesla iz javnega semena (prisma/seed.cjs →
// `Admin123!` …) prijava v produkciji ZAVRNE (src/lib/seed-passwords.ts, R578).
// Lastnik, ki tega ne ve, obtiči: ne more se prijaviti → ne more spremeniti
// gesla → ne more ustvariti admina. `/api/setup` pomaga samo, dokler baza še
// nima uporabnikov; če je bila baza enkrat semena, so vrata zaklenjena.
//
// REŠITEV: lastnik v Vercelu nastavi SKRIVNOST `ADMIN_RECOVERY_TOKEN` (≥24
// znakov, naključna) in jo enkrat uporabi prek /api/auth/recovery. Brez
// nastavljene skrivnosti je pot ZAPRTA (fail-closed, 503) — torej v produkciji
// ni nobene nove javne poti do admina, razen če se lastnik zanjo izrecno odloči.
// Po uporabi skrivnost odstrani (ali zamenja) — nasvet je v odgovoru in v
// dnevniku revizije.
//
// Zakaj skrivnost v okolju in ne "prvo geslo, ki ga kdo vpiše": ker bi slednje
// pomenilo, da prvi obiskovalec pove, kdo je admin (prevzem). Tu mora imeti
// kandidat skrivnost, ki je v Vercelu ne more prebrati nihče razen lastnika.
//
// Modul je ČIST (node:crypto + seed-passwords) — uvozi ga route IN test.

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
// Relativni uvoz (vzorec demo-access/csp iz R543/R551): modul uvaža tudi
// `src/instrumentation.ts`, ki teče izven app kompilacije — alias @/ tam ni
// zagotovljen, zato ta modul NIMA nobenega uvoza prek aliasa.
import { jeJavnoSeedGeslo } from './seed-passwords'

/** Ime okoljske spremenljivke (Vercel → Settings → Environment Variables). */
export const RECOVERY_ENV = 'ADMIN_RECOVERY_TOKEN'

/** Najkrajša dovoljena skrivnost — krajše je mogoče uganiti. */
export const RECOVERY_MIN_DOLZINA = 24

/**
 * Ali je obnovitev v tem okolju omogočena? Samo OBSTOJ in dolžina štejeta —
 * prazna/okrnjena vrednost pomeni "ni omogočeno" (fail-closed).
 */
export function recoveryOmogocen (env: Record<string, string | undefined> = process.env): boolean {
  const zeton = env[RECOVERY_ENV]
  return typeof zeton === 'string' && zeton.trim().length >= RECOVERY_MIN_DOLZINA
}

/**
 * Primerjava skrivnosti v KONSTANTNEM ČASU. Najprej sha256 obeh strani, da
 * dolžini ne uhajata (timingSafeEqual zahteva enako dolžino), nato
 * timingSafeEqual. Prazna pričakovana vrednost → nikoli ne ujema.
 */
export function zetonSeUjema (vneseni: string, pricakovani: string | undefined): boolean {
  if (!pricakovani || pricakovani.trim().length < RECOVERY_MIN_DOLZINA) return false
  if (typeof vneseni !== 'string' || vneseni.length === 0) return false
  const a = createHash('sha256').update(vneseni).digest()
  const b = createHash('sha256').update(pricakovani).digest()
  return timingSafeEqual(a, b)
}

/** Znaki brez dvoumnosti (0/O, 1/l/I) — geslo bo lastnik prepisal ročno. */
const ALFABETA = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'

/** Naključno geslo: 18 znakov + zagotovljeni razredi velikih/malih/številk/simbola. */
export function novoGeslo (dolzina = 18): string {
  const bajti = randomBytes(dolzina)
  let osnova = ''
  for (const b of bajti) osnova += ALFABETA[b % ALFABETA.length]
  return `Rk-${osnova}-${randomBytes(2).toString('hex')}9`
}

/**
 * Politika novega gesla — STROŽJA od prijavne (ta zahteva 8 znakov): zavrne
 * tudi gesla iz javnega semena, ker bi jih prijava v produkciji spet zavrnila.
 * Vrne `null`, kadar je geslo v redu, sicer opis napake.
 */
export function preveriNovoGeslo (email: string, geslo: unknown): string | null {
  if (typeof geslo !== 'string' || geslo.length < 8) return 'Geslo mora imeti vsaj 8 znakov.'
  if (geslo.length > 200) return 'Geslo je predolgo (največ 200 znakov).'
  if (jeJavnoSeedGeslo(email, geslo)) {
    return 'To geslo je iz javnega demo semena in ga prijava v produkciji zavrne — izberite drugo.'
  }
  if (!/[a-zA-Z]/.test(geslo) || !/[0-9]/.test(geslo)) {
    return 'Geslo mora vsebovati vsaj eno črko in vsaj eno številko.'
  }
  return null
}

/** Kratek, ponovljiv nasvet za odgovor in dnevnik (brez razkritja skrivnosti). */
export const RECOVERY_NAVODILO =
  'Po uspešni obnovitvi odstranite ADMIN_RECOVERY_TOKEN iz okolja Vercel (in ga po potrebi zamenjajte).'
