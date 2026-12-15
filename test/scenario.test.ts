import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { simulate, potential, positionBonus, type SiteData, type Pick } from "../src/scenario.ts";

const data: SiteData = JSON.parse(readFileSync(new URL("../data/site-data.json", import.meta.url), "utf8"));

test("simulator uden valg giver præcis den officielle rangliste", () => {
  const s = simulate(data, {});
  for (const a of data.associations) {
    const r = s.associations.find((x) => x.code === a.code)!;
    assert.ok(Math.abs(r.total - a.total) < 0.0015, `${a.code}: ${r.total} ≠ ${a.total}`);
    assert.equal(r.rank, a.rank, a.code);
  }
});

test("en sejr giver 2 point delt med antal klubber", () => {
  const m = data.leaguePhase.find((x) => x.homeGoals == null)!;
  const assoc = data.clubs.find((c) => c.id === m.home)!.association;
  const n = data.associations.find((a) => a.code === assoc)!.teamsTotal;
  const before = simulate(data, {}).associations.find((a) => a.code === assoc)!;
  const after = simulate(data, { [m.id]: "1" }).associations.find((a) => a.code === assoc)!;
  assert.ok(Math.abs(after.season - before.season - 2 / n) < 0.0015);
});

test("placeringsbonus lægges først til, når turneringens ligafase er afgjort", () => {
  const comp = data.leaguePhase.find((x) => x.homeGoals == null)!.competition;
  const picks: Record<string, Pick> = {};
  const open = data.leaguePhase.filter((x) => x.competition === comp && x.homeGoals == null);
  open.slice(0, -1).forEach((m) => (picks[m.id] = "X"));
  assert.equal(simulate(data, picks).bonusApplied[comp], false);
  picks[open[open.length - 1].id] = "X";
  const s = simulate(data, picks);
  assert.equal(s.bonusApplied[comp], true);
  const first = s.tables[comp][0];
  assert.equal(positionBonus(comp, first.position), comp === "UECL" ? 4 : 6);
});

test("maks. potentiale er konsistent", () => {
  for (const p of potential(data)) {
    assert.ok(p.minTotal >= p.total - 1e-9 && p.maxTotal >= p.minTotal, p.code);
    assert.ok(p.bestRank <= p.rank && p.rank <= p.worstRank, p.code);
    if (p.activeClubs === 0) assert.equal(p.maxTotal, p.total, p.code);
  }
});

test("sikret bonus: ikke negativ, kun for ikke-afgjorte ligafaser, og top-8-sikre klubber får 1/8-finalebonus", async () => {
  const { securedBonus } = await import("../src/scenario.ts");
  const data = JSON.parse(readFileSync(new URL("../data/site-data.json", import.meta.url), "utf8"));
  const res = securedBonus(data);
  assert.equal(res.length, data.associations.length);
  for (const a of res) {
    assert.ok(a.points >= 0 && a.seasonEffect >= 0);
    for (const c of a.clubs) {
      assert.ok(c.worstPos >= 1 && c.worstPos <= 36);
      assert.equal(c.r16Bonus > 0, c.worstPos <= 8);
    }
  }
});
