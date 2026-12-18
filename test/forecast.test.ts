import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { forecast, outcomeRealism, picksLikelihood } from "../src/forecast.ts";
import { simulate, type Pick } from "../src/scenario.ts";

const data = JSON.parse(readFileSync(new URL("../data/site-data.json", import.meta.url), "utf8"));

test("placeringssandsynligheder summer til 1 for hvert land", () => {
  const f = forecast(data, 500);
  for (const a of f.associations) {
    const s = Object.values(a.rankProbs).reduce((x, y) => x + y, 0);
    assert.ok(Math.abs(s - 1) < 0.03, `${a.code}: ${s}`);
  }
});

test("samme seed giver samme prognose", () => {
  assert.deepEqual(forecast(data, 200, 7).associations, forecast(data, 200, 7).associations);
});

test("sikre udfald (100 % hjemmesejr) giver præcis simulatorens rangliste", () => {
  const d = structuredClone(data);
  const picks: Record<string, Pick> = {};
  for (const m of d.leaguePhase) if (m.homeGoals == null) { m.odds = { probs: [1, 0, 0], source: "test" }; picks[m.id] = "1"; }
  const s = simulate(d, picks);
  const f = forecast(d, 20, 1, false);
  for (const a of s.associations) {
    const fa = f.associations.find((x) => x.code === a.code)!;
    assert.equal(fa.mostLikelyRank, a.rank, a.code);
    assert.equal(fa.rankProbs[a.rank], 1, a.code);
  }
});

test("knockout: top 8 når altid 1/8-finalen, og sandsynlighederne falder runde for runde", () => {
  const f = forecast(data, 300);
  for (const c of f.clubs) {
    assert.ok(c.pR16 >= c.pQF && c.pQF >= c.pSF && c.pSF >= c.pFinal && c.pFinal >= c.pWin, c.id);
    assert.ok(c.pR16 + 1e-9 >= c.pTop8, c.id);
  }
  for (const comp of ["UCL", "UEL", "UECL"]) {
    const w = f.clubs.filter((c) => c.comp === comp).reduce((t, c) => t + c.pWin, 0);
    assert.ok(Math.abs(w - 1) < 0.02, `${comp}: ${w}`);
  }
});

test("knockout giver flere point end ligafasen alene", () => {
  const a = forecast(data, 200, 3, false), b = forecast(data, 200, 3, true);
  const sum = (f: typeof a) => f.clubs.reduce((t, c) => t + c.expectedPoints, 0);
  assert.ok(sum(b) > sum(a) + 100);
});

test("låste udfald bruges i alle kørsler, og uden valg er prognosen uændret", () => {
  const open = data.leaguePhase.filter((m: any) => m.homeGoals == null);
  const base = forecast(data, 300, 5);
  assert.deepEqual(forecast(data, 300, 5, true, {}).associations, base.associations);
  const fixed = Object.fromEntries(open.map((m: any) => [m.id, "1"]));
  const f = forecast(data, 50, 5, false, fixed);
  for (const a of f.associations) assert.equal(Object.keys(a.rankProbs).length, 1, a.code);
});

test("realisme: mest sandsynlige placering er sandsynlig, og valg giver gennemsnitlig sandsynlighed", () => {
  const fc = forecast(data, 500, 1, false);
  const den = fc.associations.find((a) => a.code === "DEN")!;
  assert.equal(outcomeRealism(fc, "DEN", den.mostLikelyRank)!.label, "likely");
  const m = data.leaguePhase.find((x: any) => x.homeGoals == null);
  const l = picksLikelihood(data.leaguePhase, { [m.id]: "1" })!;
  assert.equal(l.picks, 1);
  assert.ok(Math.abs(l.perMatch - m.odds.probs[0]) < 0.001);
});

test("prognose-placering: hver plads bruges præcis én gang", async () => {
  const { readFileSync } = await import("node:fs");
  const { forecast } = await import("../src/forecast.ts");
  const data = JSON.parse(readFileSync("data/site-data.json", "utf8"));
  const fc = forecast(data, 500, 1);
  const ranks = fc.associations.map((a) => a.forecastRank).sort((x, y) => x - y);
  assert.deepEqual(ranks, ranks.map((_, i) => i + 1));
  for (const a of fc.associations) assert.equal(a.pForecastRank, a.rankProbs[a.forecastRank] ?? 0);
});

test("runde i gang: prognosen fryses kun mens en runde spilles", async () => {
  const { roundInProgress, lastCompletedRound } = await import("../src/round.ts");
  const ms = [
    { date: "2026-12-17", time: "18:45", homeGoals: 1, awayGoals: 0 },
    { date: "2026-12-17", time: "21:00", homeGoals: null },
    { date: "2026-12-10", time: "21:00", homeGoals: 2, awayGoals: 2 },
  ];
  assert.equal(roundInProgress(ms, new Date("2026-12-17T12:00:00Z")), "2026-12-17"); // tidlig kamp spillet = runden er i gang
  assert.equal(roundInProgress([ms[1]], new Date("2026-12-17T12:00:00Z")), null);    // før kampstart
  assert.equal(roundInProgress([ms[1]], new Date("2026-12-17T20:30:00Z")), "2026-12-17"); // 21:30 dansk tid
  assert.equal(roundInProgress([{ ...ms[1], homeGoals: 1 }], new Date("2026-12-17T23:00:00Z")), null);
  assert.equal(roundInProgress([ms[1]], new Date("2026-12-20T12:00:00Z")), null);    // udsat kamp fryser ikke
  assert.equal(lastCompletedRound(ms), "2026-12-10");
});
