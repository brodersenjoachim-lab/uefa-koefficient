import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { forecast } from "../src/forecast.ts";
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
