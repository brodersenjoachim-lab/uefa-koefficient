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
  const f = forecast(d, 20);
  for (const a of s.associations) {
    const fa = f.associations.find((x) => x.code === a.code)!;
    assert.equal(fa.mostLikelyRank, a.rank, a.code);
    assert.equal(fa.rankProbs[a.rank], 1, a.code);
  }
});
