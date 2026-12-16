# Validering af sæsonprognosen (16. december 2026)

Prognosen simulerer resten af sæsonen 10.000 gange: resterende ligafasekampe, playoff, 1/8-finale, kvartfinale,
semifinale og finale. Her er den testet på tre måder. Alle tal kan genskabes med `scripts/backtest.py` og
`scripts/backtest.ts` (se docstring i backtest.py for, hvordan ranglisten midt i december hentes).

## 1. Regler (point, bonus, deling)
Test: Ranglisten fra Wikipedia midt i december (12/12-2024 og 11/12-2025) plus de koefficientpoint, vores regler
giver for alle kampe derefter, skal give UEFA's endelige sæsonkoefficient.

| Sæson | Lande der rammer UEFA's tal (±0,01) |
|---|---|
| 2024/25 | 54 af 55 |
| 2025/26 | 54 af 55 |

Den eneste afvigelse er Rusland, som er udelukket og får en fast værdi af UEFA. Reglerne for resten af ligafasen
(2/1/0), placeringsbonus, playoff (tæller for landet), 1/8 til finale og bonus pr. runde (1,5/1/0,5) er dermed bekræftet.

## 2. Kampmodellen (kampe uden bookmakerodds)
Test: Styrkemodellen (lande- og klubkoefficient + form) beregnet midt i december, mod de faktiske resultater i de
225 kampe derefter i hver sæson. Sammenlignet med en naiv model, der kun kender hjemmebanefordelen.

| Sæson | Log-loss model | Log-loss naiv | Brier model | Brier naiv |
|---|---|---|---|---|
| 2024/25 | 0,994 | 1,026 | 0,592 | 0,616 |
| 2025/26 | 0,971 | 1,034 | 0,576 | 0,623 |

Lavere er bedre. Backtesten viste, at den oprindelige model var for skråsikker (fx 75 % forudsagt, 64-68 % faktisk).
Hældningen er derfor sat ned fra 1,6 til 1,1, som gav bedst resultat i begge sæsoner.

Sammenlignet med bookmakernes konsensus for de 54 kampe, vi har odds på nu: Den rå model afviger i gennemsnit
7 procentpoint på hjemmesejr. Efter kalibrering mod oddsene er afvigelsen 2 procentpoint.

Historiske odds indgår ikke i backtesten (kræver betalt plan), så testen gælder reservemodellen. Med rigtige odds
på de næste kampe bør prognosen være mindst lige så god.

## 3. Hele prognosen (slutplacering)
Test: Prognose lavet midt i december mod den faktiske rangliste efter sæsonen.

| | 2024/25 | 2025/26 |
|---|---|---|
| Faktisk placering inden for prognosens 98 %-interval | 98 % | 98 % |
| Gennemsnitlig sandsynlighed for den placering, der faktisk skete | 54 % | 68 % |
| Mest sandsynlige placering ramte præcist | 54 % | 78 % |
| Til sammenligning: "placeringen ændrer sig ikke" ramte | 57 % | 63 % |
| Gennemsnitlig fejl på forventet total (koefficientpoint) | 0,68 | 0,57 |

Kalibrering (begge sæsoner, 380 sandsynligheder): Når prognosen siger under 10 %, skete det i 4 %. Når den siger
over 90 %, skete det i 94 %. I midten er der få observationer, så tallene svinger mere.

Eksempel Danmark: I december 2025 gav prognosen 94 % for nr. 13. Danmark sluttede som nr. 13.
I december 2024 lå Danmark på 16. pladsen, og prognosen gav 19 % for den 16. plads, som det endte med. Det mest
sandsynlige var nr. 17 (21 %).

## 4. Robusthed (prognosen for 2026/27, Danmark)
| Variation | Nr. 10 | Nr. 11 | Nr. 12 | Nr. 13 |
|---|---|---|---|---|
| Standard (10.000 kørsler) | 27 % | 31 % | 36 % | 5 % |
| Andre tilfældighedsfrø (2 og 3) | 27 % | 31-32 % | 37 % | 5 % |
| Styrkeforskelle -25 % | 29 % | 30 % | 37 % | 5 % |
| Styrkeforskelle +25 % | 27 % | 33 % | 36 % | 5 % |
| Uden knockoutrunder | 0 % | 0 % | 11 % | 89 % |

Tilfældigheden i simuleringen flytter tallene under 1 procentpoint. Knockoutrunderne betyder meget, fordi de giver
mange koefficientpoint, så de skal med.

## Kendte forenklinger
- Fra kvartfinalen parres vinderne tilfældigt. Den rigtige lodtrækning kendes først senere.
- Uafgjorte dobbeltkampe afgøres efter styrke (forlænget spilletid og straffe er ikke simuleret).
- Pipelinen læser endnu ikke knockoutresultater. Det skal på plads, før knockoutrunderne starter i februar.
- Klubbernes historik i backtesten bygger på 2-3 sæsoner (data fra 2022/23), ikke 5.
