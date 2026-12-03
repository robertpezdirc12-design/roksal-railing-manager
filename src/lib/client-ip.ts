// client-ip — R585: IP odjemalca za TEMPOMATE in revizijo (ČIST modul).
//
// Zakaj svoj modul: `rate-limit.ts` uvaža Prismo (števec v bazi), zaradi česar
// se v testih ne da uvoziti brez žive baze. Ta funkcija je čista in varnostno
// občutljiva (od nje visi, ali tempomat šteje pravega odjemalca), zato mora
// imeti prave teste — ne le strukturnih.
//
// R585 (analiza 2026-12-03): prejšnja različica je vzela PRVI člen
// `x-forwarded-for`. Ta glava je seznam, ki mu vsak posrednik DODA svoj vnos;
// odjemalec jo lahko pošlje sam (`X-Forwarded-For: 1.2.3.4`), Vercelov rob pa
// svoj vnos doda NA KONEC. Prvi člen je torej vrednost, ki jo izbere napadalec →
// z menjavanjem glave je obšel tempomat (30/min) in zaklep po IP.
//
// Zdaj: `x-real-ip` (Vercel ga nastavi sam in prepiše odjemalčevo), sicer ZADNJI
// člen `x-forwarded-for` (vnos najbližjega zaupanja vrednega posrednika), šele
// nato edini člen (razvoj brez posrednika).

/** Glave, kot jih potrebujemo — ustreza `Headers` in `NextRequest.headers`. */
export interface GlaveNosilec {
  headers: { get (name: string): string | null }
}

/** IP odjemalca ali `'neznano'` (nikoli prazen niz). */
export function requestIp (req: GlaveNosilec): string {
  const realIp = req.headers.get('x-real-ip')?.trim()
  if (realIp) return realIp

  const forwarded = req.headers.get('x-forwarded-for')
  if (forwarded) {
    const deli = forwarded.split(',').map((d) => d.trim()).filter(Boolean)
    // ZADNJI (najbližji posrednik), ne prvi (odjemalec ga lahko izmisli)
    const kandidat = deli.length > 1 ? deli[deli.length - 1] : deli[0]
    if (kandidat) return kandidat
  }
  return 'neznano'
}
