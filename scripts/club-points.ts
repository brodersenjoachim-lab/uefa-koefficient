// Klubpoint 2026/27 pr. klub: kamppoint + bonus, turnering og om klubben stadig er med.
// Brug: node scripts/club-points.ts > data/clubs-2026-27.json
import { readFileSync } from "node:fs";
import { matchPointsFor, type Match } from "../src/coefficient.ts";
import { PARTICIPATION_BONUS } from "../src/rules.ts";

const raw = JSON.parse(readFileSync(new URL("../data/matches-2026-27.json", import.meta.url), "utf8")).matches;
type C = { name: string; association: string; points: number; competition: string; inLeaguePhase: boolean; lastDate: string };
const clubs = new Map<string, C>();
const order = ["qualifying", "main"];
raw.forEach((m: any, i: number) => {
  for (const side of ["home", "away"] as const) {
    const name = m[side], assoc = m[side + "Assoc"], key = `${assoc}:${name}`;
    const c = clubs.get(key) ?? { name, association: assoc, points: 0, competition: m.competition, inLeaguePhase: false, lastDate: "" };
    const match: Match = { id: String(i), competition: m.competition, phase: m.phase, homeClubId: `${m.homeAssoc}:${m.home}`, awayClubId: `${m.awayAssoc}:${m.away}`, homeGoals: m.homeGoals, awayGoals: m.awayGoals };
    c.points += matchPointsFor(match, key);
    if (m.phase === "main") { c.inLeaguePhase = true; c.competition = m.competition; }
    else if (!c.inLeaguePhase && (m.date ?? "") >= c.lastDate) { c.competition = m.competition; c.lastDate = m.date ?? ""; }
    clubs.set(key, c);
  }
});
const out = [...clubs.values()].map((c) => ({
  name: c.name, association: c.association, competition: c.competition, active: c.inLeaguePhase,
  points: c.points + (c.inLeaguePhase ? PARTICIPATION_BONUS[c.competition as "UCL"] ?? 0 : 0),
})).sort((a, b) => a.association.localeCompare(b.association) || b.points - a.points);
console.log(JSON.stringify({ season: "2026/27", note: "Point inkl. bonus for deltagelse i CL-ligafasen. Placeringsbonus tilføjes efter ligafasen.", clubs: out }, null, 1));
