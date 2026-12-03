// csrf — R583: preverjanje izvora pri MUTACIJSKIH zahtevah (obramba pred CSRF).
//
// ZAKAJ (analiza 2026-12-03, P1): seja je od R538 v piškotku `SameSite=Lax`.
// To pokrije klasičen cross-site POST iz tujega spletnega mesta, NE pokrije pa:
//   • istega spletnega mesta na drugi poddomeni (npr. prevzet poddomena),
//   • brskalnikov/razširitev, ki piškotek priložijo drugače,
//   • prihodnjih sprememb `SameSite` (npr. ob prehodu na `None` zaradi vgradnje).
// Zato mutacije zahtevajo še dokaz o izvoru — glava `Origin`.
//
// PRAVILA (fail-closed za brskalnike, brez ovire za programski dostop):
//   • GET/HEAD/OPTIONS → vedno dovoljeno (bralne zahteve ne spreminjajo stanja);
//   • `Sec-Fetch-Site: cross-site` → zavrnjeno (brskalnik pove pošteno);
//   • `Origin` prisoten → njegov gostitelj mora biti naš (Host / X-Forwarded-Host);
//   • `Origin` odsoten → dovoljeno: curl, Python testi, cron, mobilne skripte in
//     strežniški klici ga ne pošiljajo, piškotka pa tudi ne morejo ukrasti —
//     odsotnost glave torej NI vektorska pot za CSRF (brskalnik jo vedno pošlje
//     pri cross-origin mutaciji).
//
// Zakaj tu in ne v middleware.ts: v tem projektu middleware datoteke ni (in je
// Next 16 v prehodu na `proxy.ts`). Klic v `requirePermission` pokrije vseh 175
// avtentificiranih rut na ENEM mestu; javne mutacijske poti (prijava, demo,
// namestitev, izbira vizualizacije, CSP poročilo) kličejo pomočnik izrecno.

import type { NextRequest } from 'next/server'

/** Varno primerja gostitelja iz `Origin` z gostiteljem zahteve. */
export function isSameOriginMutation (
  req: Pick<NextRequest, 'method' | 'headers' | 'url'>
): boolean {
  const method = (req.method ?? 'GET').toUpperCase()
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true

  // Brskalnik sam pove, ali gre za cross-site zahtevo (Chrome/Firefox/Safari).
  const site = req.headers.get('sec-fetch-site')
  if (site === 'cross-site') return false

  const origin = req.headers.get('origin')
  if (!origin || origin === 'null') {
    // 'null' izvor (sandbox iframe, file://) NIKOLI ne sme uživati piškotne seje.
    return origin !== 'null'
  }

  let originHost: string
  try {
    originHost = new URL(origin).host
  } catch {
    return false
  }
  if (!originHost) return false

  const kandidati = new Set<string>()
  for (const h of [req.headers.get('host'), req.headers.get('x-forwarded-host')]) {
    if (h) kandidati.add(h.split(',')[0]!.trim().toLowerCase())
  }
  try {
    kandidati.add(new URL(req.url).host.toLowerCase())
  } catch { /* neveljaven URL — ostanejo glave */ }

  return kandidati.has(originHost.toLowerCase())
}
