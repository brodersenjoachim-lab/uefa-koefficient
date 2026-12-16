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

## Klubkoefficient (5 sæsoner)
`scripts/club_history.py` beregner UEFA's klubkoefficient for alle klubber ud fra kampsider på Wikipedia
(`data/raw-history/`, hentes med workflowet "Hent historiske kampsider") og den igangværende sæson.
Klubregler: gamle (2022/23–2023/24) og nye (fra 2024/25) pointtabeller, 20 %-gulv af landets koefficient.
Kontrol: `scripts/check-club-ranking.py` sammenligner med Wikipedias top 25 (25/25 ens pr. 14. dec. 2026).
Rå tekst fra Wikipedia er under CC BY-SA 4.0.

## Artikler
Content-motoren (forslag, research, skrivning, tjek, kladder, outreach) ligger i det private repo `coefficient-content`.
Her ligger kun de **udgivne** artikler i `data/articles/` (uden research og outreach); de skrives automatisk af
workflowet "Udgiv på sitet" i det private repo, når en artikel-PR er merget dér. Sitet læser `data/articles/index.json`.
