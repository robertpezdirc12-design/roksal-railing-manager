// setup-gate — R585: ŽETON ZA PRVO NAMESTITEV, KI JE BIL DOSLEJ SAMO V DOKUMENTACIJI.
//
// UGOTOVITEV: `config/ENV-VARS.md`, README in `docs/SECRETS.md` opisujejo
// `ROKSAL_SETUP_TOKEN` kot ključ do prvega admina (`curl -X POST /api/setup
// -H 'x-setup-token: …'`), Vercel ga ima nastavljenega — **koda pa ga ni
// preverjala**. `/api/setup` POST je bil torej javen: kdor prvi prispe na prazno
// bazo, postane administrator. Ko v bazi je uporabnik, so vrata zaklenjena
// (403) in tveganje izgine — zato se to ni nikoli pokazalo. Nevarno je ob
// obnovitvi baze: prazna baza + javna pot = prevzem s strani prvega obiskovalca.
//
// PRAVILO (fail-open samo brez skrivnosti): če `ROKSAL_SETUP_TOKEN` v okolju NI
// nastavljen, velja prejšnje vedenje (razvoj, peskovnik — prvi, ki prispe, je
// admin, kar je tam želeno). Če JE nastavljen (produkcija), mora zahteva
// prinesti enako vrednost — v glavi `x-setup-token` ali v telesu `token`.
// Primerjava je v konstantnem času (ista funkcija kot pri obnovitvi gesla).
//
// Modul je ČIST (uvaža le admin-recovery) — preverjata ga test in route.

import { zetonSeUjema } from './admin-recovery'

/** Ime okoljske spremenljivke z žetonom za prvo namestitev. */
export const SETUP_ENV = 'ROKSAL_SETUP_TOKEN'

/** Glava, ki jo dokumentacija že uporablja (`x-setup-token`). */
export const SETUP_HEADER = 'x-setup-token'

/**
 * Ali zahteva sme opraviti prvo namestitev?
 *
 * @param env      okolje (privzeto `process.env`) — injicirano zaradi testov
 * @param ponujeni vrednosti, ki jih je prinesla zahteva (glava, telo, …)
 * @returns `true` = dovoljeno; `false` = žeton manjka ali se ne ujema
 */
export function setupZetonUstreza (
  env: Record<string, string | undefined>,
  ponujeni: Array<string | null | undefined>
): boolean {
  const pricakovani = typeof env[SETUP_ENV] === 'string' ? env[SETUP_ENV]!.trim() : ''
  // Brez nastavljene skrivnosti ni česa preverjati → vedenje kot pred R585.
  if (pricakovani.length === 0) return true
  return ponujeni.some((kandidat) => typeof kandidat === 'string' && zetonSeUjema(kandidat.trim(), pricakovani))
}

/** Ali je žeton v tem okolju sploh zahtevan? (diagnostika brez razkritja vrednosti) */
export function setupZetonZahtevan (env: Record<string, string | undefined> = process.env): boolean {
  const vrednost = env[SETUP_ENV]
  return typeof vrednost === 'string' && vrednost.trim().length > 0
}
