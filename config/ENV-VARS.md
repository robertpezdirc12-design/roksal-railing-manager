# Okoljske spremenljivke (Vercel projekt `roksal-railing-manager`)

> **R585 (3. 12. 2026):** `ROKSAL_SETUP_TOKEN` je zdaj **v kodi** (`src/lib/setup-gate.ts`)
> in je edini iz te skupine, ki kaj ščiti. Ostale vrstice iz R583
> (`SESSION_SECRET`, `API_KEY_PEPPER`, `ROKSAL_SETUP_EMAIL`, `BLOB_READ_WRITE_TOKEN`)
> so še vedno brez reference v kodi. Označene so z ⚠ in razlogom; dokument ne sme obljubljati zaščite,
> ki je ni. Če jih želite uvesti, jih najprej uvedite v kodi.

> Vrednosti so šifrirane in v tem dokumentu NAMENOMO niso zapisane.
> Dejanske vrednosti so dostopne v Vercel dashboardu: Project → Settings → Environment Variables.

| Ključ | Namen | Okolje |
|---|---|---|
| `DATABASE_URL` | Neon PostgreSQL (Prisma) — glavna baza | production, preview |
| `DATABASE_URL_UNPOOLED` | Neon nepoolana povezava | production, preview |
| `POSTGRES_URL` / `POSTGRES_URL_NO_SSL` / `POSTGRES_URL_NON_POOLING` | Neon povezovalni URL-ji | production, preview |
| `POSTGRES_PRISMA_URL` | Prisma endpoint | production, preview |
| `POSTGRES_HOST` / `PGHOST` / `PGHOST_UNPOOLED` | Neon gostitelji | production, preview |
| `POSTGRES_USER` / `PGUSER` | DB uporabnik | production, preview |
| `POSTGRES_PASSWORD` / `PGPASSWORD` | DB geslo | production, preview |
| `POSTGRES_DATABASE` / `PGDATABASE` | ime baze | production, preview |
| `NEON_PROJECT_ID` | Neon projekt | production, preview |
| `NEON_AUTH_BASE_URL` / `VITE_NEON_AUTH_URL` | Neon Auth | production, preview |
| `BLOB_READ_WRITE_TOKEN` | ⚠ **NI V UPORABI (R583)** — fotografije in renderji živijo v bazi/IndexedDB, ne v Vercel Blobu. | — |
| `SESSION_SECRET` | ⚠ **NI V UPORABI (R583).** Seje niso podpisane: žeton je naključen (256 bitov) in se v bazi hrani kot SHA-256 — podpisovanje ni potrebno. Vrstica ostaja le kot opozorilo, da je ne nastavljajte misleč, da kaj ščiti. | — |
| `API_KEY_PEPPER` | ⚠ **NI V UPORABI (R583)** — sistem nima API ključev. | — |
| `ROKSAL_SETUP_TOKEN` | **R585 — V UPORABI.** Če je nastavljen, mora `POST /api/setup` prinesti enako vrednost (glava `x-setup-token`, `Authorization: Bearer …` ali telo `{"token": …}`), sicer **401**; brez njega ostane vedenje kot prej (razvoj). Prej ga je dokumentacija obljubljala, koda pa NI preverjala — ob prazni bazi je prvi obiskovalec postal admin (`src/lib/setup-gate.ts`). Prijavni zaslon polje pokaže samodejno (`GET /api/setup` → `tokenRequired`). | production, preview |
| `ROKSAL_SETUP_EMAIL` | ⚠ **NI V UPORABI (R583)** — e-pošto prvega ADMIN-a vnese uporabnik v `/setup`. | — |
| `ADMIN_RECOVERY_TOKEN` | **R584 — obnovitev admin gesla.** Naključna skrivnost ≥ 24 znakov (`openssl rand -base64 32`). Ko je nastavljena, `POST /api/auth/recovery` z `{ token, email, password? }` ponastavi geslo **administratorskega** računa (ali ustvari prvega admina, če nobenega ni): prekliče seje, počisti zaklep, zapiše revizijo `ADMIN_RECOVERY`, odgovor je `no-store`. Brez nje pot vrne **503** (fail-closed). Po uporabi jo ODSTRANITE — trajno nastavljena je trajna stranska vrata. | production (začasno, samo ob obnovitvi) |
| `ALLOW_PUBLIC_SEED_PASSWORDS` | Izhod v sili: dobesedna vrednost `YES_I_KNOW_SEED_PASSWORDS_ARE_PUBLIC` dovoli prijavo z javnimi demo gesli (`Admin123!` …). **Na produkciji se ne uporablja** — z njo se lahko prijavi vsak, ki je prebral repozitorij. Namesto tega zamenjajte gesla (`npm run db:passwords`). | samo javni demo z ločeno bazo |
| `CRON_SECRET` | Skupna skrivnost Vercel crona — brez nje GET `/api/jobs/run` vrne 401 (cron je onemogočen). Nastavi naključni long secret. | production, preview |
| `DEMO_ACCESS` | `on` vklopi demo račune in gumbe na prijavnem ekranu (`/api/auth/demo`). V razvoju zadosta ta ena spremenljivka; v produkciji od R551 demo prijava ostane ZAPRTA, dokler ni potrjena še druga vrata (`DEMO_PROD_KEY`). Demo gesla so javno znana — `src/instrumentation.ts` (R543/R551) ob zagonu strežnika z `DEMO_ACCESS=on` + `NODE_ENV=production` izpiše GLASNO tri-stanjsko opozorilo v dnevnik (zavrnjena / NAMERNO odprta). | preview (razvoj) |
| `DEMO_PROD_KEY` | Druga vrata za demo prijavo v PRODUKCIJI (R551): vrednost mora biti točno `ZNAM-DA-ODPIRAM-DEMO-V-PRODUKCIJI` — namerna potrditev, ne skrivnost (preprečuje PONESREČNO odprtje demo prijave z javno znanimi gesli; vzorec "type this exact phrase"). V razvoju ni potrebna. Brez ujemajoče vrednosti se `/api/auth/demo` v produkciji odzove, kot da je izklopljena (GET `enabled:false`, POST 404) — notranje stanje se ne razkriva. | production (samo ob namerne odprtvi demo) |
| `CSP_MODE` | Način Content-Security-Policy glave (R543): `report` (privzeto — glava `Content-Security-Policy-Report-Only`, opazovalno obdobje) ali `enforce` (izvršilna glava `Content-Security-Policy`). Prazno/neznano = `report` — tekoče namestitve se obnasajo nespremenjeno. Preklopi v `enforce` ŠELE po pregledu zbranih poročil (tabela `CspReport`); zavihek »Varnost → CSP poročila« (R545) od R551 prikazuje tudi zeleno/rumeni banner pripravljenosti `readyToEnforce` (0 kršitev v zadnjih 7 dneh = preklop varen po podatkih). | production, preview |
| `CSP_FRAME_ANCESTORS` | Vrednost direktive `frame-ancestors` (R543), npr. `none`. Neobvezna — privzeto je direktiva IZPUŠČENA (vgrajeni PDF predogled iframe bi jo prelomil; zaščita pred clickjackingom teče prek `X-Frame-Options: SAMEORIGIN`). | production, preview |
| `AUTH_RATE_MAX` | Meja poskusov prijave na IP/min (privzeto **30**, veljavna samo celo število >0). Lokalni pas in CI nastavita 100000, ker se 22 skupin zaporedoma prijavlja z 127.0.0.1; v produkciji pusti PRAZNO — sicer so brute-force vrata odprta. | razvoj, CI |
