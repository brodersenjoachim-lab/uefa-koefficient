#!/usr/bin/env bash
# Henter friske data fra Wikipedia og genberegner. Brug: bash scripts/update.sh
set -euo pipefail
cd "$(dirname "$0")/.."
RAW=.cache/wiki; mkdir -p "$RAW"
S=scripts
python3 -I $S/wiki_fetch.py "UEFA coefficient" "$RAW/coef.txt"
# Kun afsnittet "Current ranking" bruges af parseren (den finder selv tabellen)
python3 -I $S/parse_wiki_ranking.py "$RAW/coef.txt" data/ranking-wikipedia.json
i=0; args=()
while IFS='|' read -r comp phase title; do
  i=$((i+1)); sleep 3
  f="$RAW/${title// /_}.txt"
  python3 -I $S/wiki_fetch.py "$title" "$f"
  args+=("$comp:$phase:$f")
done <<'LIST'
UCL|qualifying|2026–27 UEFA Champions League qualifying
UCL|main|2026–27 UEFA Champions League league phase
UEL|qualifying|2026–27 UEFA Europa League qualifying
UEL|main|2026–27 UEFA Europa League league phase
UECL|qualifying|2026–27 UEFA Conference League qualifying (first and second round matches)
UECL|qualifying|2026–27 UEFA Conference League qualifying (third and play-off round matches)
UECL|main|2026–27 UEFA Conference League league phase
LIST
python3 -I $S/parse_wiki_matches.py data/matches-2026-27.json "${args[@]}"
node --test test/coefficient.test.ts test/wikidata.test.ts
# På kampaftener er Wikipedias landetabel bagud i forhold til kampsiderne, så motor og tabel
# kan afvige i nogle timer. Det må ikke stoppe opdateringen af resultater.
node --test test/scenario.test.ts || echo "ADVARSEL: motor og Wikipedias landetabel afviger (normalt på kampaftener, indtil tabellen opdateres)"
node --test test/shortnames.test.ts || echo "ADVARSEL: klubber uden kort navn (se data/club-short-names.json)"
python3 -I scripts/league-tables.py
node scripts/check-season.ts
node scripts/club-points.ts > data/clubs-2026-27.json
python3 -I scripts/fetch_odds.py || echo "ADVARSEL: odds kunne ikke hentes, bruger reservemodel"
python3 -I test/test_odds.py
python3 -I scripts/build-site-data.py
node scripts/forecast.ts 10000
node --test test/forecast.test.ts
python3 -I scripts/build-history.py
python3 -I scripts/club_history.py
python3 -I scripts/check-club-ranking.py "$RAW/coef.txt" | tail -1
