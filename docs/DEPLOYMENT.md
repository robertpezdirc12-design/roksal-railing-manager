# NAMESTITEV IN DEPLOYMENT — Roksal Manager (R464)

> Posodobljeno ob R583 (3. 12. 2026): preverjene številke migracij, opomba o
> dnevnem cronu in o tem, da `Caddyfile` ni produkcijska konfiguracija.

## Lokalni razvoj (PostgreSQL — embedded)

```bash
bun install
bun run db:up            # embedded PostgreSQL na :54329 (prvič inicializira .pgdata)
bun run db:migrate:deploy  # veriga migracij (prisma/migrations/)
bun run db:seed          # demo podatki (seed.cjs + seed-r442.cjs)
bun run dev              # http://localhost:3000
bun run db:down          # ustavi embedded PostgreSQL
```

`DATABASE_URL` za razvoj: `postgresql://roksal:roksal@localhost:54329/roksal`

## Migracijski workflow (issue #1 §2)

- **Produkcija uporablja IZKLJUČNO `prisma migrate deploy`** (veriga v `prisma/migrations/`, trenutno 18 map: `20261009000000_r464_init` … `20261026000000_r564_price_approval`).
- `db:push` je RAZVOJNO/RECOVERY orodje — skripta zavrne z opozorilom; eksplicitni izhod je `db:push:force`.
- Sveža PostgreSQL baza se postavi izključno iz repozitorija + migracij (CI job `migrations` to dokaže na vsakem pushu).
- Spremembe sheme: uredi `prisma/schema.prisma` → `bun run db:migrate` (ustvari migracijo) → commit migracije SKUPAJ s spremembo sheme.

## Prehod SQLite → PostgreSQL (R464)

Zgodovina: rekonstrukcija (R431) je bila zgrajena na SQLite (sandbox omejitve). R464 je prehod zaključil:

1. `datasource.provider` preklopljen na `postgresql` (celotna shema preverjena — brez SQLite-specifičnih tipov; JSON podaljaški so `String`, količine `Float`, denar `Decimal(12,2)`).
2. Veriga migracij začeta s `20261009000000_r464_init` (from-empty → celotna trenutna shema; 94 modelov).
3. Denarna polja (21) so `Decimal @db.Decimal(12,2)` — baza jamči 2 decimalki; JSON meja serializira kot number (`src/lib/db.ts`).
4. Testni suite je provider-agnostičen: vsi neposredni vpogledi v bazo tečejo prek Prisma (`TEST_DB_URL`).
5. Backup/DR je provider-agnostičen (`ops/backup.sh` + `ops/export-db.mjs` — nosilec PG podatkov so `export/*.json`).
6. CI (`.github/workflows/ci.yml`) poganja celoten regresijski suite na PostgreSQL service containerju (5 grup, obvezen gate).

### Preklop produkcije (Neon) — izvedeno ob R464

Produkcijska Neon baza je vsebovala IZVIRNO shemo (75 tabel, R120–R430 era) z demo podatki (3 stranke, 3 projekti, 1 testni račun). Preklop:

```sql
ALTER SCHEMA public RENAME TO legacy_r430;   -- izvorna shema + podatki OHRANJENI
CREATE SCHEMA public;
```
nato `prisma migrate deploy` (ustvari novo shemo) in deploy aplikacije. Stari podatki ostanejo dosegljivi v shemi `legacy_r430` za vpogled/migracijo po potrebi.

## Produkcija (Vercel + Neon)

- Deploy: CLI (`vercel deploy --prod`) ali git-integracija (Vercel GitHub App nameščen na račun `robertpezdirc12-design` → `vercel git connect`).
- Okoljske spremenljivke projekta (Vercel): `DATABASE_URL` (Neon pooler), `SESSION_SECRET`, `API_KEY_PEPPER`, `ROKSAL_SETUP_TOKEN`/`ROKSAL_SETUP_EMAIL` (prvi admin prek `/api/setup`), `BLOB_READ_WRITE_TOKEN`.
- Prvi zagon po preklopu: ni uporabnikov → odpre se začetna namestitev (`/api/setup` z ROKSAL_SETUP_TOKEN).
- Migracije ob deployu: `bun run db:migrate:deploy` (Vercel build command: `prisma migrate deploy && next build` — glej Vercel nastavitve).

## Build

- `next build` z ODKRITIM `ignoreBuildErrors` — TypeScript napaka pade build (issue #1 §6).
- Output: `standalone` (samostojen strežnik za self-host; na Vercelu neuporabljen, a ohranjen).


## Opombe po analizi R583 (3. 12. 2026)

- **Vzdrževalni cron teče enkrat dnevno** (`vercel.json`, `30 3 * * *`). Retryji
  obvestil (`obvestila-retry`) in webhookov (`webhook-retry`) so zato zamaknjeni
  do naslednjega teka. Dve možnosti brez menjave načrta: (a) zunanji
  razporejevalnik (cron-job.org, GitHub Actions schedule, GitLab schedule)
  kliče `GET /api/jobs/run?job=obvestila-retry` s
  `Authorization: Bearer $CRON_SECRET` vsakih 15 min; (b) na plačljivem načrtu
  se interval v `vercel.json` skrajša (`*/15` za retry, `*/5` za `seje-gc`).
- **`Caddyfile` v korenu ni produkcijska konfiguracija** — je orodje predogleda
  peskovnika (`XTransformPort`). V produkcijsko podobo ne sodi.
- **CSRF**: mutacije zahtevajo ujemajoč `Origin` (`src/lib/csrf.ts`, klic v
  `getSessionUser`). Če aplikacijo postavljate za proxy, ki prepisuje `Host`,
  poskrbite, da `X-Forwarded-Host` nosi javno ime — sicer bodo mutacije iz
  brskalnika zavrnjene (403/401).
- **Meje sinhronizacije**: paket ≤ 20 operacij in ≤ 3 MB, fotografija ≤ 3 MB
  (odjemalec) oz. 4 MB (strežnik), telo zahteve ≤ 4,4 MB. Pri samostojnem
  gostovanju brez platformskega limita teh mej ne dvigujte brez meritve.
- **Preverjanje pred izdajo**: `bun run typecheck && bun run lint && bun run test`
  (120 testov) + `bash ops/secret-audit.sh` + zagon na sveži bazi z
  `prisma migrate deploy` in `SEED_CONFIRM=YES_DEMO_DATA bun run db:seed`.

## Prvi admin in obnovitev gesla (R584)

Podrobna navodila so v README → *Prvi admin in pozabljeno geslo*. Na kratko:

- prazna baza: korenska stran `/` ponudi začetno namestitev (`POST /api/setup`), prvi
  račun postane `ADMIN`; vrata se trajno zaprejo z `system.setup.completedAt`;
- baza s semenskimi uporabniki: javna demo gesla so v produkciji **zavrnjena**,
  zato zaženite `npm run db:passwords` (z produkcijskim `DATABASE_URL`) ali
  začasno nastavite `ADMIN_RECOVERY_TOKEN` in uporabite stran `/obnovitev`
  (obrazec) ali `POST /api/auth/recovery`;
- `ALLOW_PUBLIC_SEED_PASSWORDS` na produkciji **ne** uporabljajte.

## Objavljanje na Vercel — kaj velja od R584

Izkušnja 3. 12. 2026 (R584): koda je bila v `main`, produkcija pa je še vedno
tekla različico R582. Vzroka sta dva in oba je treba poznati, preden kdo reče
»popravki niso na strežniku«:

1. **Projekt ne objavlja samodejno iz Gita.** Ob pushu v `main` se ne zgodi nič;
   objava mora biti sprožena ročno (Vercel → *Deployments* → *Create Deployment*
   ali prek API-ja `POST /v13/deployments`). Če želite samodejno objavljanje:
   *Project → Settings → Git* — povezava z repozitorijem mora biti aktivna
   (`gitProviderOptions.createDeployments` = `enabled`, ne `disabled`).
2. **Paket Hobby omejuje število objav na dan** — po preseženih 100 objavah API
   vrne `402 Payment Required` s kodo `api-deployments-free-per-day` in objava
   ni mogoča do naslednjega dneva. **Promocija obstoječe objave v produkcijo ne
   ustvari nove objave** in zato NI predmet te omejitve: *Deployments* → izbrana
   objava → ⋯ → *Promote to Production*.

Preverjanje, katera različica dejansko teče: `GET /api/public/version` (javno,
brez skrivnosti; vrne `main-<sha7>`), za prijavljene tudi `GET /api/version`.
To preverjanje od R585 teče tudi samodejno: `.github/workflows/deploy-drift.yml`
vsak dan ob 06:00 UTC primerja objavljeno oznako z zadnjim commitom na `main` in
ob razliki pade (vidno v Actions). Če se vrstica ne ujema z zadnjim commitom v `main`, objava ni bila
izvedena — to ni napaka aplikacije.

> **Za obnovitev gesla admina** (`/obnovitev`, R584) mora biti objavljena
> različica, ki to pot vsebuje; na starejši objavi stran vrne 404. Takrat ostane
> pot prek Neona (`--sql`, glej README → *Prvi admin in pozabljeno geslo*).
