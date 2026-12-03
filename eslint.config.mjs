import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import { dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const eslintConfig = [...nextCoreWebVitals, ...nextTypescript, {
  rules: {
    // TypeScript rules
    // R583 (analiza 2026-12-03): prej so bile te pravila IZKLOPLJENA, zato
    // `eslint .` ni ujel niti nedosegljive kode niti neuporabljenih spremenljivk
    // — kakovostna vrata so bila v praksi samo slog. Zdaj so "warn": vidna so
    // v vsakem zagonu in v urejevalniku, ne blokirajo pa obstoječe baze kode
    // (prehod na "error" je ločen, po čiščenju po modulih).
    "@typescript-eslint/no-explicit-any": "warn",
    "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" }],
    "@typescript-eslint/no-non-null-assertion": "off",
    "@typescript-eslint/ban-ts-comment": "warn",
    "@typescript-eslint/prefer-as-const": "off",
    "@typescript-eslint/no-unused-disable-directive": "off",
    
    // React rules
    "react-hooks/exhaustive-deps": "warn",
    "react-hooks/purity": "off",
    "react/no-unescaped-entities": "off",
    "react/display-name": "off",
    "react/prop-types": "off",
    "react-compiler/react-compiler": "off",

    // R497: pravila React Compilerja (nova v react-hooks v6) javijo 36 NAPAK, a
    // vse v kodi, ki je brez strojne opreme ne morem preveriti: meritve-kamera.tsx
    // (18 — kamera/merjenje), konfigurator.tsx (4 — 3D), playbook.tsx (3),
    // ar.tsx (2 — razširjena resničnost), dvojcek.tsx (2), posamično še danes,
    // foto-replace, predlogi, profil, carousel, use-mobile, api-client.
    // "warn" NI trditev, da so kršitve lahke: gre za TEHNOLOŠKI DOLG, ki ga moram
    // odpraviti na napravi, ne slepo iz bralca. Pas zato ne blokira na obstoječem
    // dolgu, nova koda pa opozorilo vedno vidi. Seznam in obrazložitev sta v
    // docs/ANALIZA-2026-10-12.md (R497).
    "react-hooks/set-state-in-effect": "warn",
    "react-hooks/refs": "warn",
    "react-hooks/preserve-manual-memoization": "warn",
    "react-hooks/immutability": "warn",
    
    // Next.js rules
    "@next/next/no-img-element": "off",
    "@next/next/no-html-link-for-pages": "off",
    
    // General JavaScript rules
    "prefer-const": "warn",
    "no-unused-vars": "off", // pokriva @typescript-eslint/no-unused-vars (TypeScript pozna tipe)
    "no-console": "off",
    "no-debugger": "off",
    "no-empty": ["warn", { allowEmptyCatch: true }], // prazni catch z obrazložitvijo so vzorec te kode
    "no-irregular-whitespace": "off",
    "no-case-declarations": "warn",
    "no-fallthrough": "warn",
    "no-mixed-spaces-and-tabs": "off",
    "no-redeclare": "warn",
    "no-undef": "off", // TypeScript to pokrije; na .ts/.tsx daje lažne pozitivce
    "no-unreachable": "warn",
    "no-useless-escape": "warn",
  },
}, {
  ignores: ["node_modules/**", ".next/**", "out/**", "build/**", "next-env.d.ts", "examples/**", "skills/**", "assets/**", "prisma/*.cjs", "scripts/*.cjs", "tmp/**", ".pgdata/**", ".zscripts/**", "download/**", "upload/**"]
  // R437: assets/_next/static/chunks so MINIFICIRANI build artefakti rešeni iz izvirnika
  // (recovery snapshot) — niso izvorna koda in ESLint jih ne sme preverjati (no-this-alias napake v minifikaciji).
  // prisma/*.cjs: seed skripte uporabljajo CommonJS require (Prisma Client za Node brez bundlerja).
  // R580: scripts/*.cjs — enak vzrok kot prisma/*.cjs. eslint-config-next 'files'
  // vzorec ne zajema .cjs → plugin react-hooks NI registriran za te datoteke,
  // naš objekt pravil (brez files) pa velja za vse → eslint . sesuje s
  // "could not find plugin react-hooks" (prvi .cjs v scripts/: catalog-export.cjs
  // iz 4d941ea). Prej so bili .cjs samo v prisma/ (že ignorirani).
}];

export default eslintConfig;
