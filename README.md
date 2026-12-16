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

1. **Forslag** (`scripts/pitches.ts`, `src/content/angles.ts`): workflow "Artikelforslag" laver dagligt forslag (Danmark først, andre lande med spring/milepæle/bedste placering) og opretter én issue pr. runde med afkrydsningsbokse.
2. **Valg**: når Joachim krydser et forslag af, kører "Skriv valgt artikel": research med web-søgning i landets medier (`data/media.json`), faktaark og færdige blokke (faktabokse, grafer, tabeller), Claude (`claude-opus-5-5`) skriver en dansk og en engelsk version (egne søgeord, engelsk vinkel til internationalt publikum), krydshenvist via `translations`.
3. **Tjek** (`src/content/validate.ts`): alle tal skal stå i faktaarket, blokke skal findes, interne links skal være kendte sider, eksterne links skal stamme fra researchen. Ét nyt forsøg, ellers vises problemerne i PR'en.
4. **Godkendelse**: PR med artiklen, research, søgeord og outreach-forslag. **Merge = udgiv.** Sitet viser kun `status: "published"`.
- Kræver secret `ANTHROPIC_API_KEY` og at Actions må oprette PR'er.
- Lokalt: `node scripts/pitches.ts --issue-body` og `node scripts/write-article.ts --pitch <id> --dry`.

### Logiktjek (verificeringslag 2)
`src/content/logic.ts`: faste regler (fx "X kan ikke nå forbi torsdag", når X slet ikke spiller = selvfølgelighed; "X spiller ikke", når X har hold i runden = selvmodsigelse) og en gennemlæsning, hvor Claude læser som skeptisk redaktør mod faktaarket (selvmodsigelser, selvfølgeligheder, forkerte konklusioner, udokumenterede påstande, for skråsikre formuleringer). Fejl sendes tilbage til skribenten (op til 2 omskrivninger); resten vises i PR'en. Kør på en eksisterende artikel: `node scripts/review-article.ts <slug> [--rules-only]`.
