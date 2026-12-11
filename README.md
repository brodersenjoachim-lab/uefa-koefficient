# UEFA-koefficient

Beregningsmotor og data til landekoefficienten (5-års rangliste), som senere driver rangliste, scenarier og "maks. potentiale".

## Indhold
- `src/rules.ts`: UEFA's pointregler 2024/25-2026/27 (kamppoint, bonus for ligafase og knockoutrunder, afrunding).
- `src/coefficient.ts`: klubpoint, landets sæsonkoefficient og 5-års rangliste.
- `data/ranking-wikipedia.json`: UEFA's officielle sæsontal 2022/23-2026/27 for alle 55 lande.
- `data/matches-2026-27.json`: alle kampe i CL, EL og ECL 2026/27 inkl. kvalifikation (spillede og kommende).
- `scripts/wiki_fetch.py`, `parse_wiki_ranking.py`, `parse_wiki_matches.py`: henter og parser data fra Wikipedia.

## Kommandoer
- `npm test`: tests (Node 22+, ingen afhængigheder).
- `npm run verify`: beregner 2026/27 ud fra kampene og sammenligner med UEFA's tal.

## Status (11. dec. 2026)
Vores egen beregning af 2026/27 rammer UEFA's tal for alle 55 lande. 5-års summerne stemmer også.

## Kilde og licens
Data fra en.wikipedia.org under CC BY-SA 4.0. Sitet skal angive Wikipedia som kilde.
