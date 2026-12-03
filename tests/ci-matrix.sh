#!/usr/bin/env bash
# tests/ci-matrix.sh — R583 (analiza 2026-12-03): PONOVNO NAPISANO.
#
# ZAKAJ: prejšnja različica je naštevala 70 regresijskih skupin (r437 … r573) in
# sklicevala datoteke, kot so `tests/r551.py`. Teh datotek v repozitoriju NI
# (`.gitignore:87-88` jih izključuje; `.github/workflows/ci.yml` pojasni, da so
# bile odstranjene ob čiščenju). Posledica: `bash tests/ci-matrix.sh --all` je
# padla na prvi skupini, `tests/ci-local.sh` pa je trdil, da je „matrika …
# edini vir resnice“, medtem ko je bila prazna.
#
# ZDAJ: edini avtomatski suite so unit testi (vitest) — `tests/unit/*.test.ts`
# in `src/**/*.test.ts`. Ta skripta ohrani star CLI (--list, --json, --all,
# <skupina>), da se klicatelji (ci-local.sh, run-all.sh, dokumenti) ne zlomijo,
# a izvaja RESNIČNE teste.
#
# Uporaba:
#   bash tests/ci-matrix.sh --list      # ime skupine na vrstico (za ci-local)
#   bash tests/ci-matrix.sh --json      # JSON seznam (za CI matriko)
#   bash tests/ci-matrix.sh --all       # vsi unit testi
#   bash tests/ci-matrix.sh unit        # isto kot --all
set -uo pipefail
cd "$(dirname "$0")/.."

GRUPE=(unit)

# Izvajalec: bun, če je na voljo (repozitorij je pisan zanj), sicer npm/npx.
if command -v bun >/dev/null 2>&1; then
  RUN=(bunx vitest run)
elif command -v npx >/dev/null 2>&1; then
  RUN=(npx --no-install vitest run)
else
  echo "✗ manjka izvajalec: bun ali npx (vitest)." >&2
  exit 127
fi

MODE="${1:?uporaba: ci-matrix.sh <skupina>|--list|--json|--all}"

case "$MODE" in
  --list) printf '%s\n' "${GRUPE[@]}"; exit 0 ;;
  --json) printf '["%s"]\n' "${GRUPE[*]}"; exit 0 ;;
  --all) ;;
  unit) ;;
  *) echo "neznana skupina: $MODE (razpoložljive: ${GRUPE[*]})" >&2; exit 2 ;;
esac

if [ ! -d node_modules ]; then
  echo "✗ node_modules manjka — zaženi 'bun install' (ali 'npm ci')." >&2
  exit 1
fi

echo "::group::unit (vitest)"
"${RUN[@]}"
STATUS=$?
echo "::endgroup::"

if [ "$STATUS" -eq 0 ]; then
  echo "═══ ${MODE}: ✓ vsi unit testi zeleni"
else
  echo "═══ ${MODE}: ✗ unit testi rdeči (izhod $STATUS)"
fi
exit "$STATUS"
