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

## Content-motor (artikler)

- `src/content/facts.ts` regner vinkler ud for et fokusland før en runde (status, danske kampe, "hold med", scenarier). Alle tal i artikler kommer herfra.
- `scripts/write-article.ts` lader Claude (`claude-opus-5-5`) skrive artiklen ud fra faktaarket; `src/content/validate.ts` afviser tal, der ikke står i arket (ét nyt forsøg, ellers markeres kladden).
- Artikler ligger i `data/articles/<slug>.json` + `index.json`. Sitet viser kun `status: "published"`.
- Workflow "Skriv artikler" kører dagligt, skriver en optakt tidligst 3 dage før næste runde og åbner en PR. **Merge = udgiv.** Kræver secret `ANTHROPIC_API_KEY`.
- Lokalt: `node scripts/write-article.ts preview --dry` viser faktaarket uden API-kald.
