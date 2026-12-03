# Roksal Railing Manager

Poslovno-operativni sistem za **Roksal d.o.o.** — od prvega voda do zaključene
montaže ograj, fasad in teras: CRM, ponudbe s podpisom, proizvodnja, teren
(tudi brez signala), računi in **fotomontaža PREJ/POTEM** iz uradnih Roksalovih
gradiv.

> **Stanje:** izdaja **v1.77.4**, iteracija **R583**.
> Zadnja sprememba: temeljita analiza (`docs/ANALIZA-2026-12-03.md`) in
> popravki — paketna sinhronizacija, CSRF/izvor, meje fotografij, IA, CI.
> Zgodovina razvoja (R120–R582) je v [`docs/ZGODOVINA.md`](docs/ZGODOVINA.md).

---

## Kazalo

1. [Kaj sistem pokriva](#kaj-sistem-pokriva)
2. [Hitri začetek](#hitri-začetek)
3. [Arhitektura](#arhitektura)
4. [Varnost](#varnost)
5. [Teren brez signala (offline/PWA)](#teren-brez-signala-offlinepwa)
6. [Testiranje in CI](#testiranje-in-ci)
7. [Operacije in uvajanje](#operacije-in-uvajanje)
8. [Struktura repozitorija](#struktura-repozitorija)
9. [Konvencije](#konvencije)
10. [Znane omejitve](#znane-omejitve)
11. [Dokumentacija](#dokumentacija)

---

## Kaj sistem pokriva

| Sklop | Moduli |
|---|---|
| **Vodstvo** | Danes (dnevni cockpit), preglednica KPI, poročila |
| **Prodaja** | stranke, CRM, povpraševanja, ponudbe s primerjalnimi paketi in podpisom, pogodbe, računi, plačila |
| **Projekti** | projektni paketi, dokumenti, BOM, dobavnice, garancije, portal stranke |
| **Teren** | nalogi, meritve s kamero (kalibracija, več pogledov), foto-vizualizacija, fotogrametrija, digitalni dvojček, montaža + QA, primopredaja |
| **Proizvodnja** | proizvodni nalogi, elementi, kontrole kakovosti, odprema |
| **Skladišče** | zaloga z loti in rezervacijami, picking, nabava, dobavitelji, orodje, vozila |
| **Katalog** | produkti, družine, variante, ceniki s pravili in **odobritvijo cen** |
| **Nadzor** | uporabniki in pravice, revizija, varnostna kopija, CSP poročila, integracije/webhooki |

Merilni engine je namerno **determinističen** (brez runtime AI v izračunu):
vsaka meritev nosi `status` + `statusNote` s provenienco (kalibracija, soglasje
pogledov, ročni popravek), ocena pa ne gre v BOM — v BOM gre le potrjena
meritev.

## Hitri začetek

Potrebuješ **Node 20+** in **bun** (priporočeno; repozitorij je pisan zanj) ali
npm kot izvajalec skriptov.

```bash
bun install                  # odvisnosti (bun.lock je vir resnice)

bun run db:up                # embedded PostgreSQL na :54329 (prvič ustvari .pgdata)
bun run db:migrate:deploy    # veriga migracij (prisma/migrations/)
SEED_CONFIRM=YES_DEMO_DATA bun run db:seed   # demo podatki (destruktivno — zato potrditev)

bun run dev                  # http://localhost:3000
bun run db:down              # ustavi embedded bazo
```

Razvojni `DATABASE_URL`: `postgresql://roksal:roksal@localhost:54329/roksal`

Prva namestitev na prazni bazi gre skozi `/setup` (ustvari prvega ADMIN-a;
prevzem je atomaren in se po prvem uspehu zaklene). Demo računi se prikažejo
samo ob `DEMO_ACCESS=on`, v produkciji pa dodatno zahtevajo `DEMO_PROD_KEY`.

| Ukaz | Namen |
|---|---|
| `bun run dev` | razvojni strežnik (port 3000) |
| `bun run build` / `bun run start` | produkcijska gradnja (standalone) in zagon |
| `bun run typecheck` | `tsc --noEmit` |
| `bun run lint` | ESLint |
| `bun run test` | unit testi (vitest) |
| `bun run db:seed` | demo podatki (zahteva `SEED_CONFIRM`) |
| `bash tests/ci-local.sh` | lokalni relejni pas (typecheck, lint, baza, aplikacija, testi) |

## Arhitektura

```
Brskalnik (PWA)                      Next.js 16 App Router                 Infra
┌────────────────────────┐           ┌──────────────────────────────┐      ┌───────────────┐
│ page.tsx → AppShell    │           │ 200 × route.ts               │      │ Vercel        │
│  ├ store (zustand)     │  fetch    │  ├ auth.ts    (seja)         │      │  cron 03:30   │
│  ├ module-view (lazy)  │ ────────► │  ├ csrf.ts    (izvor)        │ ───► │ Neon Postgres │
│  └ 105 modulov         │           │  ├ permissions-core (39)     │      └───────────────┘
│ IndexedDB: queue/photo │           │  ├ rate-limit (DB, okno)     │
│ SW: shell + GET /api   │ ◄──────── │  └ sync (idempotenca opId)   │
└────────────────────────┘   sync    └──────────────────────────────┘
```

- **Sklad:** Next.js 16.1 (standalone), React 19, TypeScript 5, Tailwind 4 +
  shadcn/ui, Prisma 6.11 + PostgreSQL, Zustand 5, Zod 4, Vitest 3.
- **En vir resnice na plast:** navigacija (`src/lib/nav-registry.ts`), pravice
  (`src/lib/permissions-core.ts`), CSP (`src/lib/csp.ts`), obvestila
  (`src/lib/notify.ts`), paketi sinhronizacije (`src/lib/sync-batch.ts`).
- **Čisti lib-i** (`measure-engine`, `quote-core`, `price-approval-core`,
  `fence-run-engine`, `nav-registry`, `csp`, `sync-batch`, `csrf`) ne uvažajo
  Prisme ali `next/*` — zato so testirljivi brez brskalnika in baze.

## Varnost

| Ukrep | Kje |
|---|---|
| Gesla: scrypt N=2¹⁷ (OWASP), sol na geslo, samodejna nadgradnja starih hashov | `src/lib/auth.ts` |
| Seje: 256-bitni žeton, v bazi **samo SHA-256**, `httpOnly; SameSite=Lax; Secure` piškotek, 7 dni | `src/lib/auth.ts` |
| Dve plasti zavor: tempomat 30/min po IP (v bazi, porazdeljen) + zaklep računa (5 napak → 15 min) | `src/lib/rate-limit.ts`, `auth.ts` |
| RBAC: 39 pravic v 5 vlogah, `requirePermission` na vsaki ruti | `src/lib/permissions-core.ts` |
| CSRF: mutacije zahtevajo ujemajoč `Origin` (ali odsotnost — programski klienti); preverjanje teče v `getSessionUser`, zato velja za **vse** avtentificirane poti | `src/lib/csrf.ts`, `src/lib/auth.ts` |
| Javni žetoni (portal, vizualizator, pregled): 128-bitni, preklic + potek, tempomat na žeton, GDPR-vrata za fotografije | `src/app/api/public/*` |
| Revizija: vsaka občutljiva mutacija v **isti transakciji** | `src/lib/audit.ts` |
| Glave: `nosniff`, HSTS, `X-Frame-Options`, `Permissions-Policy`, CSP (Report-Only privzeto) | `next.config.ts`, `src/lib/csp.ts` |
| Namestitev: atomarni prevzem prek `Setting` PK (P2002 = nekdo drug je bil prvi) | `src/app/api/setup/route.ts` |
| Demo: dvojna vrata v produkciji (`DEMO_ACCESS` + `DEMO_PROD_KEY`), javno seed geslo zavrnjeno | `src/lib/demo-access.ts`, `src/lib/seed-passwords.ts` |
| Skrivnosti: `bash ops/secret-audit.sh` pregleda delovno kopijo **in** zgodovino | `ops/secret-audit.sh` |

> Vklop izvršilnega CSP: `CSP_MODE=enforce` (po pregledu tabele `CspReport`;
> zavihek *Varnost → CSP poročila* pokaže pripravljenost). `CSP_FRAME_ANCESTORS`
> je neobvezen — privzeto je direktiva izpuščena (vgrajeni PDF predogled),
> clickjacking krije `X-Frame-Options: SAMEORIGIN`.

## Teren brez signala (offline/PWA)

- Dejanja gredo v IndexedDB (`queue`, `photos`, `cache`, `drafts`), `opId`
  generira odjemalec → strežnik je idempotenten (`SyncOp`).
- Ob vrnitvi signala vrsto izprazni stran (`syncNow`) ali — če je zavihek
  zaprt — Service Worker prek Background Sync (`roksal-sync`; iOS Safari tega
  ne podpira in sinhronizira ob odprtju).
- **Paketi (R583):** vrsta se pošilja v kosih po **≤ 20 operacij in ≤ 3 MB**
  (`src/lib/sync-batch.ts`, zrcaljeno v `public/sw.js`). Strežnik zavrne paket
  > 50 operacij ali telo > 4,4 MB, zato kos mora biti manjši.
- Fotografija se pred uvrstitvijo stisne (1600 px / q0.7, po potrebi 1280/0.6)
  na največ **3 MB**; večja se zavrne z jasnim sporočilom.
- Ob odjavi ali zamenjavi uporabnika se pobriše **vse** lokalno (vrsta,
  fotografije, predpomnilnik, osnutki, tudi Cache Storage).

## Testiranje in CI

```bash
bun run test        # vitest — tests/unit/*.test.ts + src/**/*.test.ts
bun run typecheck   # tsc --noEmit
bun run lint        # eslint .
bash tests/ci-local.sh   # + migracije, seed, živa aplikacija, testi
bash ops/secret-audit.sh # skrivnosti v kopiji in zgodovini
```

86 testov v 12 datotekah. Pokrivajo čiste lib-e (`measure-engine`,
`sync-batch`, `csrf`, `nav-registry`, `demo-access`, `seed-passwords`,
`laser-meter`, `webxr-ar`, `katalog-roksal`) in **arhitekturne pogodbe**:

- `api-auth-guard` — vsaka od 200 API rut mora imeti vrata (seja/pravica/cron/
  javni žeton) ali biti izrecno na seznamu javnih poti z obrazložitvijo;
- `sync-contract` — meje paketa in vrste operacij se morajo ujemati med
  odjemalcem, Service Workerjem in strežnikom (prej so se tiho razhajale).

`.github/workflows/ci.yml` zažene `typecheck`, `lint`, teste, strog
`next build` in `prisma migrate deploy` na sveži PostgreSQL.

> **Zgodovinska opomba:** regresijske skupine `r437`–`r573` so bile enkratne
> verifikacijske skripte, odstranjene ob čiščenju repozitorija. `tests/ci-matrix.sh`
> jih je še vedno skliceval (70 skupin, 0 datotek) — od R583 izvaja unit teste,
> CLI pa ostaja enak (`--list`, `--json`, `--all`, `unit`).

## Operacije in uvajanje

- **Produkcija:** Vercel (standalone build) + Neon PostgreSQL. Shema gre
  izključno skozi `prisma migrate deploy`; `db:push` je razvojno orodje in se
  zavrne brez izrecne potrditve.
- **Vzdrževalna opravila:** `GET /api/jobs/run` (Vercel cron, `CRON_SECRET`);
  `GET /api/jobs/run?job=<ključ>` za eno opravilo iz zunanjega razporejevalnika
  (npr. retryje na 15 min, ko gostovanje dovoli le dnevni cron);
  `POST /api/jobs/run { key }` za ročni zagon (`security.read`). Opravila:
  `seje-gc`, `portal-gc`, `obvestila-gc`, `obvestila-retry`, `webhook-retry`,
  `csp-gc`; `varnostna-kopija` je ročna (`ops/backup.sh`).
- **Kopija in obnova:** `ops/backup.sh` (baza + repozitorij, šifrirano
  AES-256, off-site na GitLab), `ops/restore.sh --verify`, `ops/drill.sh`
  (vaja obnove iz off-site kopije).
- **Predogledno okolje:** `Caddyfile` (port 81) je orodje peskovnika
  (`XTransformPort`) — **ne sme** v javno dostopno produkcijsko podobo.

## Struktura repozitorija

| Pot | Vsebina |
|---|---|
| `src/app/api/` | 200 API rut (App Router) |
| `src/app/` | strani: prijava, nastavitev, portal, javna meritev/vizualizator, pregled |
| `src/components/roksal/` | 105 modulov + ogrodje (`app-shell`, `module-view`) |
| `src/lib/` | 93 knjižnic; domenski motorji in infrastruktura |
| `prisma/` | shema (94 modelov), 18 migracij, semenske skripte z varovalom |
| `public/` | manifest, `sw.js` (PWA), offline stran, Roksalovi viri z `MANIFEST.json` |
| `tests/` | unit testi (vitest), `ci-local.sh`, `ci-matrix.sh`, sonde |
| `ops/` | backup/restore/drill, secret-audit, dev-serve, deploy-status |
| `docs/` | analize, route map, deploy, obvestila, webhooki, zgodovina |
| `config/` | `ENV-VARS.md` (okoljske spremenljivke) in `vercel.json` |

## Konvencije

- **Oznaka iteracije `R<n>`** v komentarjih pove, *kaj* je bilo spremenjeno in
  *zakaj* — vključno s premisleki in zavrnitvami. To je najdragocenejši del
  repozitorija; nove spremembe naj nosijo svojo oznako.
- **Komentarji in uporabniška sporočila so v slovenščini**, identifikatorji v
  kodi v angleščini ali slovenščini brez šumnikov (dogovor obstoječe kode).
- **Vsaka občutljiva mutacija** gre skozi `$transaction` skupaj z revizijo.
- **Denar** je v bazi `Decimal(12,2)`; na JSON meji se pretvori v število
  (`src/lib/db.ts`), zato zaokroževanje poteka z `round2` (`quote-core.ts`).
- **Nova ruta** mora imeti vrata (`requirePermission`) in ustrezno revizijo.

## Znane omejitve

Te so zavestno zapisane, ne skrite (podrobno v
[`docs/ANALIZA-2026-12-03.md`](docs/ANALIZA-2026-12-03.md)):

- **CSP je privzeto Report-Only** in v `script-src` dovoljuje `'unsafe-inline'`
  (Next.js injicira skripte brez nonce). Preklop v `enforce` je lastnikova
  odločitev po pregledu poročil; nonce je naslednji korak.
- **Ni globalnega middleware-a** — avtorizacija je per-ruta (`requirePermission`).
  CSRF je rešen v `src/lib/csrf.ts`, ki ga kliče `requirePermission`.
- **`noImplicitAny` je izklopljen**, ESLint pa ima pravilnostna pravila na
  `warn` (R583) — prehod na `error` po čiščenju po modulih.
- **Cron teče enkrat dnevno** (`vercel.json`), zato retryji obvestil in
  webhookov čakajo do naslednjega teka; na plačljivem načrtu se interval skrajša.
- **`Prisma.Decimal.prototype.toJSON`** je globalno prepisan na `toNumber()`
  (združljivost z obstoječim frontendom) — natančnost ostaja decimalna v bazi.
- **`Caddyfile`** je predogledno orodje, ne produkcijska konfiguracija.
- **Demo podatki** so generični in izrecno označeni; uradni Roksalovi viri so
  ločeni in nosijo SHA-256 manifest.

## Dokumentacija

| Dokument | Vsebina |
|---|---|
| [`docs/ANALIZA-2026-12-03.md`](docs/ANALIZA-2026-12-03.md) | temeljita analiza (arhitektura, varnost, najdbe P0–P2, načrt) |
| [`docs/ZGODOVINA.md`](docs/ZGODOVINA.md) | zgodovina razvoja R120–R582 (arhivirani README) |
| [`docs/ROUTE-MAP.md`](docs/ROUTE-MAP.md) | karta strani in API rut |
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | namestitev, migracije, okolja |
| [`config/ENV-VARS.md`](config/ENV-VARS.md) | okoljske spremenljivke in njihov pomen |
| [`docs/notifications.md`](docs/notifications.md), [`docs/webhooks.md`](docs/webhooks.md) | obvestila in webhooki |
| [`docs/SECRETS.md`](docs/SECRETS.md) | kje živijo skrivnosti in kako se rotirajo |
| [`ops/`](ops/) | backup, restore, drill, secret-audit, dev-serve |

---

© 2026 Roksal d.o.o. · interni sistem · [docs/](docs/)
