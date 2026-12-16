// Kører Monte Carlo-prognosen og skriver data/forecast.json (+ nøglen "forecast" i site-data.json).
// Brug: node scripts/forecast.ts [antal kørsler]
import { readFileSync, writeFileSync } from "node:fs";
import { forecast } from "../src/forecast.ts";

const file = new URL("../data/site-data.json", import.meta.url);
const data = JSON.parse(readFileSync(file, "utf8"));
const runs = Number(process.argv[2] ?? 10000);
const t0 = Date.now();
const f = { generatedAt: data.generatedAt, oddsFetchedAt: data.oddsSource?.fetchedAt ?? null,
  note: "Monte Carlo over resterende ligafasekampe og knockoutrunderne (playoff til finale). Placering = ranglisten efter sæsonen 2026/27.", ...forecast(data, runs) };
writeFileSync(new URL("../data/forecast.json", import.meta.url), JSON.stringify(f));
data.forecast = f;
writeFileSync(file, JSON.stringify(data));
const den = f.associations.find((a) => a.code === "DEN")!;
console.log(`forecast: ${runs} kørsler på ${((Date.now() - t0) / 1000).toFixed(1)} s, ${f.bookmakerMatches}/${f.matches} kampe med bookmakerodds. DEN: mest sandsynligt nr. ${den.mostLikelyRank} (nu ${den.currentRank}), op ${Math.round(den.pUp * 100)} %, ned ${Math.round(den.pDown * 100)} %`);
