// Klubpoint 2026/27 pr. klub: kamppoint + bonus, turnering og om klubben stadig er med.
// Brug: node scripts/club-points.ts > data/clubs-2026-27.json
//
// points       = kamppoint (inkl. kvalifikation) + deltagelsesbonus (CL). Bruges af simulatoren (src/scenario.ts),
//                som selv lægger placeringsbonus til, når en ligafase er færdig. Må derfor IKKE indeholde placeringsbonus.
// bonusPoints  = optjent placeringsbonus + 1/8-finalebonus fra færdigspillede ligafaser.
// seasonPoints = points + bonusPoints: klubbens samlede landepoint i sæsonen (det tal, der deles med antal klubber).
// events       = hver hændelse, der har givet point (kamp, bonus), i datoorden.
import { readFileSync } from "node:fs";
import { matchPointsFor, type Match } from "../src/coefficient.ts";
import { PARTICIPATION_BONUS, KNOCKOUT_ROUND_BONUS, leaguePositionBonus } from "../src/rules.ts";

type Comp = "UCL" | "UEL" | "UECL";
type Ev = {
  date: string; kind: "match" | "participation" | "position" | "r16"; competition: Comp; points: number;
  phase?: "qualifying" | "main"; opponent?: string; home?: boolean; goalsFor?: number; goalsAgainst?: number; aet?: boolean; position?: number;
};
const root = new URL("../", import.meta.url);
const raw = JSON.parse(readFileSync(new URL("data/matches-2026-27.json", root), "utf8")).matches;
const tables = JSON.parse(readFileSync(new URL("data/league-tables-2026-27.json", root), "utf8"));
type C = { name: string; association: string; points: number; competition: string; inLeaguePhase: boolean; lastDate: string; events: Ev[] };
const clubs = new Map<string, C>();
const lastMain: Record<string, string> = {};
const firstMain: Record<string, string> = {};
raw.forEach((m: any, i: number) => {
  if (m.phase === "main" && m.date) {
    if (m.homeGoals !== null && (!lastMain[m.competition] || m.date > lastMain[m.competition])) lastMain[m.competition] = m.date;
    if (!firstMain[m.competition] || m.date < firstMain[m.competition]) firstMain[m.competition] = m.date;
  }
  for (const side of ["home", "away"] as const) {
    const name = m[side], assoc = m[side + "Assoc"], key = `${assoc}:${name}`;
    const other = side === "home" ? "away" : "home";
    const c = clubs.get(key) ?? { name, association: assoc, points: 0, competition: m.competition, inLeaguePhase: false, lastDate: "", events: [] };
    const match: Match = { id: String(i), competition: m.competition, phase: m.phase, homeClubId: `${m.homeAssoc}:${m.home}`, awayClubId: `${m.awayAssoc}:${m.away}`, homeGoals: m.homeGoals, awayGoals: m.awayGoals, wentToExtraTime: m.aet };
    const pts = matchPointsFor(match, key);
    c.points += pts;
    if (m.homeGoals !== null) c.events.push({ date: m.date ?? "", kind: "match", competition: m.competition, phase: m.phase, points: pts,
      opponent: `${m[other + "Assoc"]}:${m[other]}`, home: side === "home", goalsFor: m[side + "Goals"], goalsAgainst: m[other + "Goals"], ...(m.aet ? { aet: true } : {}) });
    if (m.phase === "main") { c.inLeaguePhase = true; c.competition = m.competition; }
    else if (!c.inLeaguePhase && (m.date ?? "") >= c.lastDate) { c.competition = m.competition; c.lastDate = m.date ?? ""; }
    clubs.set(key, c);
  }
});
// Bonus fra færdigspillede ligafaser (officiel stilling, data/league-tables-2026-27.json)
const bonus = new Map<string, number>();
for (const comp of ["UCL", "UEL", "UECL"] as Comp[]) {
  if (!tables[comp]?.complete) continue;
  tables[comp].order.forEach((cid: string, i: number) => {
    const c = clubs.get(cid); if (!c) return;
    const pos = i + 1, date = lastMain[comp];
    const pb = leaguePositionBonus(comp, pos);
    if (pb > 0) c.events.push({ date, kind: "position", competition: comp, points: pb, position: pos });
    let b = pb;
    if (pos <= 8) { c.events.push({ date, kind: "r16", competition: comp, points: KNOCKOUT_ROUND_BONUS[comp], position: pos }); b += KNOCKOUT_ROUND_BONUS[comp]; }
    bonus.set(cid, b);
  });
}
const out = [...clubs.entries()].map(([key, c]) => {
  const part = c.inLeaguePhase ? PARTICIPATION_BONUS[c.competition as Comp] ?? 0 : 0;
  if (part > 0) c.events.push({ date: firstMain[c.competition] ?? "", kind: "participation", competition: c.competition as Comp, points: part });
  const b = bonus.get(key) ?? 0;
  const order = { participation: 0, match: 1, position: 2, r16: 3 };
  c.events.sort((x, y) => x.date.localeCompare(y.date) || order[x.kind] - order[y.kind]);
  return { name: c.name, association: c.association, competition: c.competition, active: c.inLeaguePhase,
    points: c.points + part, bonusPoints: b, seasonPoints: c.points + part + b, events: c.events.filter((e) => e.points > 0 || e.kind === "match") };
}).sort((a, b) => a.association.localeCompare(b.association) || b.seasonPoints - a.seasonPoints);
console.log(JSON.stringify({ season: "2026/27",
  note: "points = kamppoint + CL-deltagelsesbonus (bruges af simulatoren). seasonPoints = points + placerings-/1/8-finalebonus fra færdige ligafaser. events = pointgivende hændelser.",
  clubs: out }, null, 1));
