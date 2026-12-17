import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { simulate, potential, positionBonus, rankFromClubPoints, KO_BONUS, type SiteData, type Pick } from "../src/scenario.ts";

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
    if (p.activeClubs === 0) assert.equal(p.maxTotal, p.minTotal, p.code); // ingen klubber: intet spænd (Rusland får sin faste værdi)
  }
});

test("maks. potentiale: klubber fra samme land i samme turnering kan ikke alle vinde den", () => {
  // Lav et kunstigt land med fire klubber i samme turnering: loftet skal være mindre end fire gange én klubs loft.
  const d = JSON.parse(JSON.stringify(data));
  const comp = "UECL";
  const ids = d.leaguePhase.filter((m: any) => m.competition === comp && m.homeGoals == null).flatMap((m: any) => [m.home, m.away]);
  const four = [...new Set(ids)].slice(0, 4) as string[];
  const one = (() => { const x = JSON.parse(JSON.stringify(data)); return x; })();
  for (const c of d.clubs) if (four.includes(c.id)) c.association = "DEN";
  const den = potential(d).find((p) => p.code === "DEN")!;
  const base = potential(one).find((p) => p.code === "DEN")!;
  assert.ok(den.maxTotal > base.total);
  // Kun én kan vinde finalen: højst 2 klubber i finalen og 1 finalesejr.
  const teams = d.associations.find((a: any) => a.code === "DEN").teamsTotal;
  assert.ok((den.maxTotal - base.maxTotal) * teams < 4 * 9 * 2 + 4 * 4 * 0.5 + 4 * 4, "for højt loft");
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

test("Rusland får sin faste sæsonværdi ved sæsonens slutning, ikke undervejs", () => {
  const rus = data.associations.find((a: any) => a.code === "RUS");
  if (!rus || rus.teamsTotal) return;
  const prev = Object.keys(rus.seasons).sort().slice(-5, -1);
  const fixed = rus.seasons[prev[prev.length - 1]];
  const pts = new Map(data.clubs.map((c: any) => [c.id, c.points]));
  const end = rankFromClubPoints(data, pts as any, true).find((a) => a.code === "RUS")!;
  const now = rankFromClubPoints(data, pts as any).find((a) => a.code === "RUS")!;
  assert.equal(end.season, fixed);
  assert.equal(now.season, rus.seasons[Object.keys(rus.seasons).sort().at(-1)!]);
  assert.equal(potential(data).find((p) => p.code === "RUS")!.maxTotal, end.total);
});

test("1/8-finalebonus til nr. 1-8, når en ligafase er afgjort i simulatoren", () => {
  for (const comp of ["UCL", "UEL", "UECL"] as const) {
    const open = data.leaguePhase.filter((m: any) => m.competition === comp && m.homeGoals == null);
    if (!open.length) continue;
    const picks = Object.fromEntries(open.map((m: any) => [m.id, "X"]));
    const s = simulate(data, picks as any);
    const t = s.tables[comp];
    const first = t[0], ninth = t[8];
    const gain = (id: string) => (s.clubPoints.get(id) ?? 0) - (data.clubs.find((c: any) => c.id === id)?.points ?? 0);
    const draws = (id: string) => open.filter((m: any) => m.home === id || m.away === id).length;
    assert.equal(gain(first.id), draws(first.id) + positionBonus(comp, 1) + KO_BONUS[comp]);
    assert.equal(gain(ninth.id), draws(ninth.id) + positionBonus(comp, 9));
    return;
  }
});
