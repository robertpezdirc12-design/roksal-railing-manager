// seed-passwords.mjs — R584: zrcalo `src/lib/seed-passwords.ts` za CLI orodja.
//
// Namen: `scripts/rotate-seed-passwords.mjs` mora ZAVRNITI, da bi lastniku
// nastavilo geslo, ki je v javnem repozitoriju — sicer bi orodje "popravilo"
// prijavo tako, da bi zapisalo geslo, ki ga prijava v produkciji spet zavrne.
// Ker CLI teče z `node` (brez uvažanja `.ts`), je seznam tu ponovljen.
//
// DRIFT: test `tests/unit/password-hash.test.ts` primerja ta seznam z
// `JAVNA_SEED_GESLA` iz TS modula — če se eden spremeni brez drugega, test pade.

export const DOVOLI_JAVNA_GESLA_FRAZA = 'YES_I_KNOW_SEED_PASSWORDS_ARE_PUBLIC'

/** Pari [e-pošta, geslo] iz prisma/seed.cjs (javni demo računi). */
export const JAVNA_SEED_GESLA = [
  ['admin@roksal.si', 'Admin123!'],
  ['vodja@roksal.si', 'Vodja123!'],
  ['monter@roksal.si', 'Monter123!'],
  ['skladisce@roksal.si', 'Skladisce123!'],
  ['proizvodnja@roksal.si', 'Proizvodnja123!'],
]

const MNOZICA = new Set(JAVNA_SEED_GESLA.map(([e, g]) => `${e}\u0000${g}`))

export function jeJavnoSeedGeslo (email, geslo) {
  return MNOZICA.has(`${String(email).trim().toLowerCase()}\u0000${geslo}`)
}

/**
 * Preveri novo geslo po politiki, ki je STROŽJA od aplikacijske (ta zahteva 8
 * znakov): zavrne javna seed gesla in prekratka gesla. Vrne `null`, če je v
 * redu, sicer opis napake v slovenščini.
 */
export function preveriNovoGeslo (email, geslo) {
  if (typeof geslo !== 'string' || geslo.length < 8) {
    return 'geslo mora imeti vsaj 8 znakov'
  }
  if (geslo.length > 200) {
    return 'geslo je predolgo (največ 200 znakov)'
  }
  if (jeJavnoSeedGeslo(email, geslo)) {
    return 'to geslo je iz javnega demo semena in ga prijava v produkciji ZAVRNE — izberite drugo'
  }
  return null
}
