// Kører Monte Carlo-prognosen og skriver data/forecast.json (+ nøglen "forecast" i site-data.json).
// Brug: node scripts/forecast.ts [antal kørsler]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { forecast } from "../src/forecast.ts";
import { roundInProgress, lastCompletedRound } from "../src/round.ts";

const file = new URL("../data/site-data.json", import.meta.url);
const data = JSON.parse(readFileSync(file, "utf8"));
const runs = Number(process.argv[2] ?? 10000);
const t0 = Date.now();
const outFile = new URL("../data/forecast.json", import.meta.url);
// Prognosen regnes kun om, når ingen runde er i gang. Under kampene beholdes den forrige,
// så den ikke flytter sig på halvlegsstillinger eller live-odds.
const live = roundInProgress(data.leaguePhase ?? [], new Date());
if (live && existsSync(outFile) && !process.env.FORECAST_FORCE) {
  data.forecast = JSON.parse(readFileSync(outFile, "utf8"));
  writeFileSync(file, JSON.stringify(data));
  console.log(`forecast: runden ${live} er i gang, beholder prognosen fra ${data.forecast.generatedAt}`);
  process.exit(0);
}
const f = { generatedAt: data.generatedAt, oddsFetchedAt: data.oddsSource?.fetchedAt ?? null,
  updatedAfterRound: lastCompletedRound(data.leaguePhase ?? []),
  note: "Monte Carlo over resterende ligafasekampe og knockoutrunderne (playoff til finale). Placering = ranglisten efter sæsonen 2026/27. Regnes kun om, når ingen runde er i gang.", ...forecast(data, runs) };
writeFileSync(outFile, JSON.stringify(f));
data.forecast = f;
writeFileSync(file, JSON.stringify(data));
const den = f.associations.find((a) => a.code === "DEN")!;
console.log(`forecast: ${runs} kørsler på ${((Date.now() - t0) / 1000).toFixed(1)} s, ${f.bookmakerMatches}/${f.matches} kampe med bookmakerodds. DEN: mest sandsynligt nr. ${den.mostLikelyRank} (nu ${den.currentRank}), op ${Math.round(den.pUp * 100)} %, ned ${Math.round(den.pDown * 100)} %`);
