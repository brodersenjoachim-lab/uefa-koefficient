// Monte Carlo-backtest: prognosen fra midt i december 2024 og 2025 mod den faktiske slutrangliste.
// Kør efter scripts/backtest.py. Brug: node scripts/backtest.ts [kørsler]
import { readFileSync, writeFileSync } from "node:fs";
import { forecast } from "../src/forecast.ts";

const runs = Number(process.argv[2] ?? 5000);
const out: unknown[] = [];
const rel = Array.from({ length: 10 }, () => ({ n: 0, p: 0, hit: 0 }));
for (const year of [2024, 2025]) {
  const scen = JSON.parse(readFileSync(new URL(`../.cache/bt/scenario-${year}.json`, import.meta.url), "utf8"));
  const f = forecast(scen, runs, 1);
  const actual = scen.actual as Record<string, { rank: number; total: number }>;
  let inInterval = 0, n = 0, pActual = 0, pStay = 0, logl = 0, loglStay = 0, mode = 0, modeStay = 0, totErr = 0, totErrStay = 0;
  const rows = [];
  for (const a of f.associations) {
    const act = actual[a.code];
    if (!act || a.code === "RUS") continue;
    n++;
    const p = a.rankProbs[act.rank] ?? 0;
    pActual += p; logl -= Math.log(Math.max(p, 1 / runs));
    if (act.rank >= a.bestRank && act.rank <= a.worstRank) inInterval++;
    if (a.mostLikelyRank === act.rank) mode++;
    for (const [r, pr] of Object.entries(a.rankProbs)) {
      if (pr < 0.005) continue;
      const b = rel[Math.min(9, Math.floor(pr * 10))];
      b.n++; b.p += pr; b.hit += Number(r) === act.rank ? 1 : 0;
    }
    if (a.currentRank === act.rank) modeStay++;
    totErr += Math.abs(a.expectedTotal - act.total);
    const start = scen.associations.find((x: { code: string }) => x.code === a.code);
    totErrStay += Math.abs(start.total - act.total);
    rows.push({ code: a.code, dec: a.currentRank, mostLikely: a.mostLikelyRank, pMostLikely: a.rankProbs[a.mostLikelyRank], actual: act.rank, pActual: p, range: [a.bestRank, a.worstRank], expTotal: a.expectedTotal, actualTotal: act.total });
  }
  const s = { season: scen.season, associations: n,
    actualRankInside98Interval: +(inInterval / n).toFixed(3),
    mostLikelyRankCorrect: +(mode / n).toFixed(3), naiveSameRankCorrect: +(modeStay / n).toFixed(3),
    meanProbOfActualRank: +(pActual / n).toFixed(3),
    meanAbsErrorTotal: +(totErr / n).toFixed(3), meanAbsErrorTotalNaive: +(totErrStay / n).toFixed(3),
    examples: rows.filter((r) => ["DEN", "POL", "NOR", "GRE", "CZE", "TUR", "SCO", "AUT", "SUI", "BEL", "NED", "POR", "FRA"].includes(r.code)) };
  out.push(s);
  console.log(JSON.stringify({ ...s, examples: undefined }));
  for (const r of s.examples) console.log(`  ${r.code}: dec nr. ${r.dec}, mest sandsynligt nr. ${r.mostLikely} (${Math.round((r.pMostLikely ?? 0) * 100)} %), faktisk nr. ${r.actual} (prognose ${Math.round(r.pActual * 100)} %), forventet total ${r.expTotal} vs faktisk ${r.actualTotal}`);
}
const reliability = rel.map((b, i) => ({ bucket: `${i * 10}-${i * 10 + 10}%`, n: b.n, predicted: b.n ? +(b.p / b.n).toFixed(3) : null, actual: b.n ? +(b.hit / b.n).toFixed(3) : null }));
console.log("Kalibrering af placeringssandsynligheder (begge sæsoner):");
for (const b of reliability) if (b.n) console.log(`  ${b.bucket}: n=${b.n}, forudsagt ${b.predicted}, faktisk ${b.actual}`);
out.push({ reliability });
writeFileSync(new URL("../.cache/bt/report-mc.json", import.meta.url), JSON.stringify(out, null, 1));
