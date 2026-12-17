// Beregner 2026/27-sæsonkoefficienten ud fra kampe og sammenligner med UEFA's tal (via Wikipedia).
// Brug: node scripts/check-season.ts
import { readFileSync } from "node:fs";
import { associationSeason, type Club, type Match, type ClubSeasonProgress } from "../src/coefficient.ts";

const root = new URL("../", import.meta.url);
const raw = JSON.parse(readFileSync(new URL("data/matches-2026-27.json", root), "utf8")).matches;
const ranking = JSON.parse(readFileSync(new URL("data/ranking-wikipedia.json", root), "utf8")).associations;

const clubs = new Map<string, Club>();
const id = (name: string, assoc: string) => {
  const k = `${assoc}:${name}`;
  if (!clubs.has(k)) clubs.set(k, { id: k, name, association: assoc });
  return k;
};
const ucl = new Set<string>();
const matches: Match[] = raw.map((m: any, i: number) => {
  const h = id(m.home, m.homeAssoc), a = id(m.away, m.awayAssoc);
  if (m.competition === "UCL" && m.phase === "main") { ucl.add(h); ucl.add(a); }
  return { id: String(i), competition: m.competition, phase: m.phase, homeClubId: h, awayClubId: a,
    homeGoals: m.homeGoals, awayGoals: m.awayGoals, wentToExtraTime: m.aet };
});
// Officiel ligafasestilling: placeringsbonus tæller først, når turneringens ligafase er færdigspillet
const tables = JSON.parse(readFileSync(new URL("data/league-tables-2026-27.json", root), "utf8"));
const pos = new Map<string, { competition: "UCL" | "UEL" | "UECL"; position: number | null }>();
for (const comp of ["UCL", "UEL", "UECL"] as const) {
  if (!tables[comp]?.complete) continue;
  tables[comp].order.forEach((cid: string, i: number) => pos.set(cid, { competition: comp, position: i + 1 }));
}
// Nr. 1-8 i en færdigspillet ligafase er direkte i 1/8-finalen: UEFA giver 1/8-finalebonus med det samme.
const progress: ClubSeasonProgress[] = [...new Set([...ucl, ...pos.keys()])].map((c) => {
  const p = pos.get(c);
  return { clubId: c, leaguePhase: [p ?? { competition: "UCL", position: null }],
    knockout: p && p.position !== null && p.position <= 8 ? [{ competition: p.competition, reached: "R16" as const }] : [] };
});
const entitled = Object.fromEntries(ranking.map((r: any) => [r.code, r.teamsTotal]));
const ours = new Map(associationSeason({ season: "2026/27", clubs: [...clubs.values()], matches, progress, entitledClubs: entitled })
  .map((r) => [r.association, r]));

let ok = 0; const bad: string[] = [];
for (const r of ranking) {
  const o = ours.get(r.code);
  const official = r.seasons["2026–27"];
  const mine = o?.coefficient ?? 0;
  if (Math.abs(mine - official) < 0.0015) ok++;
  else bad.push(`${r.code.padEnd(4)} UEFA ${official.toFixed(3).padStart(7)}  os ${mine.toFixed(3).padStart(7)}  klubber os/UEFA ${o?.clubCount ?? 0}/${r.teamsTotal}  point ${o?.totalPoints ?? 0}`);
}
const unknown = [...ours.keys()].filter((k) => !ranking.some((r: any) => r.code === k));
console.log(`${ok}/${ranking.length} lande stemmer`);
bad.forEach((b) => console.log(b));
if (unknown.length) console.log("Ukendte landekoder:", unknown.join(", "));
import { writeFileSync } from "node:fs";
writeFileSync(new URL("../data/verification.json", import.meta.url),
  JSON.stringify({ matching: ok, total: ranking.length, checkedAt: new Date().toISOString() }));
// Vores egen sæsonkoefficient pr. land: sitet bruger den, så tallene følger kampene, selv når Wikipedias ranglistetabel halter.
writeFileSync(new URL("../data/season-calc.json", import.meta.url),
  JSON.stringify(Object.fromEntries(ranking.map((r: any) => [r.code, ours.get(r.code)?.coefficient ?? r.seasons["2026–27"]]))));
