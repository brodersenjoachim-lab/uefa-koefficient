// Monte Carlo-prognose: spiller de resterende ligafasekampe mange gange med 1X2-sandsynligheder
// (bookmakerkonsensus hvor vi har den, ellers reservemodellen), derefter knockoutrunderne
// (playoff, 1/8-, kvart-, semifinale og finale) med klubstyrker kalibreret til odds, og tæller,
// hvor ofte hvert land ender på hver placering ved sæsonens afslutning.
// Forenklinger: lodtrækning inden for UEFA's seedningspar er tilfældig, fra kvartfinalen parres
// vinderne tilfældigt, og en uafgjort dobbeltkamp afgøres efter styrke (forlænget spilletid/straffe).
import { simulate, rankFromClubPoints, positionBonus, COMPS, KO_BONUS, type SiteData, type Pick, type LeagueMatch, type Comp, type RankedAssociation } from "./scenario.ts";

export interface MatchProbs { probs: [number, number, number]; source: string }
export type ForecastMatch = LeagueMatch & { odds?: MatchProbs };

export interface AssociationForecast {
  code: string; currentRank: number;
  rankProbs: Record<string, number>;   // placering -> sandsynlighed (kun > 0)
  mostLikelyRank: number; expectedRank: number;
  bestRank: number; worstRank: number; // 1%- og 99%-fraktil, ikke teoretisk loft
  expectedTotal: number; totalP10: number; totalP90: number;
  pUp: number; pDown: number;          // sandsynlighed for at stige/falde mindst én plads
}
export interface ClubForecast {
  id: string; comp: Comp; expectedPoints: number;   // koefficientpoint resten af sæsonen inkl. bonus
  pTop8: number; pTop24: number; expectedPosition: number;
  pR16: number; pQF: number; pSF: number; pFinal: number; pWin: number;
}
export interface Forecast {
  runs: number; seed: number; matches: number; bookmakerMatches: number;
  associations: AssociationForecast[]; clubs: ClubForecast[];
}

/** Lille, deterministisk PRNG (mulberry32), så samme data giver samme prognose. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const quantile = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)))];
const r3 = (x: number) => Math.round(x * 1000) / 1000;

type Strengths = Map<string, number>;
const HOME = 0.3;
/** Hældning i 1X2-modellen (samme som build-site-data.py); valgt ved backtest, se scripts/backtest.py. */
export const SLOPE = 1.1;
/** Samme formel som reservemodellen i build-site-data.py: d = styrkeforskel (+ hjemmebane). */
export function probsFromStrength(d: number): [number, number, number] {
  const pd = Math.max(0.18, 0.28 - 0.06 * Math.min(Math.abs(d), 1.7));
  const ph = (1 - pd) / (1 + Math.exp(-SLOPE * d));
  return [ph, pd, 1 - pd - ph];
}

/** Spiller knockoutrunderne for én turnering ud fra ligafasens slutstilling. Lægger point til `pts`. */
function playKnockout(order: string[], comp: Comp, str: Strengths, rand: () => number, pts: Map<string, number>,
  reached: Map<string, number>) {
  const s = (id: string) => str.get(id) ?? 3.5;
  const add = (id: string, x: number) => pts.set(id, (pts.get(id) ?? 0) + x);
  const leg = (home: string, away: string, neutral = false) => {
    const [p1, px] = probsFromStrength(s(home) - s(away) + (neutral ? 0 : HOME));
    const u = rand();
    const r = u < p1 ? 1 : u < p1 + px ? 0 : -1;
    add(home, r === 1 ? 2 : r === 0 ? 1 : 0); add(away, r === -1 ? 2 : r === 0 ? 1 : 0);
    return r; // +1 = hjemmesejr set fra home
  };
  const tie = (a: string, b: string) => { // a er seedet (hjemme i 2. kamp)
    const score = -leg(b, a) + leg(a, b);
    if (score !== 0) return score > 0 ? a : b;
    return rand() < 1 / (1 + Math.exp(-SLOPE * (s(a) - s(b)))) ? a : b;
  };
  const bonus = (id: string, round: number) => { add(id, KO_BONUS[comp]); reached.set(id, Math.max(reached.get(id) ?? 0, round)); };
  const pos = (p: number) => order[p - 1];
  const shuffle2 = <T,>(x: [T, T]): [T, T] => (rand() < 0.5 ? x : [x[1], x[0]]);
  // Playoff: 9/10 mod 23/24, 11/12 mod 21/22, 13/14 mod 19/20, 15/16 mod 17/18
  const poWinners: string[][] = [];
  for (const [s1, s2] of [[9, 23], [11, 21], [13, 19], [15, 17]]) {
    const seeded = [pos(s1), pos(s1 + 1)], unseeded = shuffle2([pos(s2), pos(s2 + 1)]);
    poWinners.push([tie(seeded[0], unseeded[0]), tie(seeded[1], unseeded[1])]);
  }
  // 1/8-finale: 1/2 mod vindere fra 15/16-17/18, 3/4 mod 13/14-19/20, 5/6 mod 11/12-21/22, 7/8 mod 9/10-23/24
  const r16: [string, string][] = [];
  [[1, 3], [3, 2], [5, 1], [7, 0]].forEach(([top, idx]) => {
    const w = shuffle2(poWinners[idx] as [string, string]);
    r16.push([pos(top), w[0]], [pos(top + 1), w[1]]);
  });
  let alive = r16.flat();
  alive.forEach((id) => bonus(id, 1));
  let round = 1;
  let ties = r16;
  while (ties.length > 1) {
    const winners = ties.map(([a, b]) => tie(a, b));
    round++;
    winners.forEach((id) => bonus(id, round));
    for (let i = winners.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [winners[i], winners[j]] = [winners[j], winners[i]]; }
    ties = [];
    for (let i = 0; i < winners.length; i += 2) ties.push([winners[i], winners[i + 1]]);
  }
  // Finale: én kamp på neutral bane
  const [a, b] = ties[0];
  const r = leg(a, b, true);
  const champ = r === 1 ? a : r === -1 ? b : (rand() < 1 / (1 + Math.exp(-SLOPE * (s(a) - s(b)))) ? a : b);
  reached.set(champ, 5);
}

/**
 * @param fixed Udfald, brugeren har valgt i simulatoren (kamp-id -> 1/X/2). De bruges i alle kørsler i stedet
 *   for at blive trukket, så prognosen viser chancerne givet brugerens scenarie. Brug samme seed med og uden
 *   valg, så forskellen kun skyldes valgene.
 */
export function forecast(data: SiteData & { leaguePhase: ForecastMatch[]; clubs: { id: string; strength?: number }[] },
  runs = 10000, seed = 20261216, knockout = true, fixed: Record<string, Pick> = {}): Forecast {
  const str: Strengths = new Map(data.clubs.filter((c) => c.strength != null).map((c) => [c.id, c.strength!]));
  const open = data.leaguePhase.filter((m) => m.homeGoals == null);
  const probs = open.map((m) => m.odds?.probs ?? [0.4, 0.27, 0.33]);
  const rand = rng(seed);
  const n = data.associations.length;
  const rankCount = new Map(data.associations.map((a) => [a.code, new Array<number>(n + 1).fill(0)]));
  const totals = new Map(data.associations.map((a) => [a.code, [] as number[]]));
  const clubIds = new Set(data.leaguePhase.flatMap((m) => [m.home, m.away]));
  const clubAgg = new Map([...clubIds].map((id) => [id, { pts: 0, top8: 0, top24: 0, pos: 0, comp: "UCL" as Comp, ko: [0, 0, 0, 0, 0] }]));
  const base = simulate(data, {});
  const basePts = base.clubPoints;

  for (let r = 0; r < runs; r++) {
    const picks: Record<string, Pick> = {};
    open.forEach((m, i) => {
      const u = rand(), [p1, px] = probs[i]; // trækkes altid, så tilfældighederne er ens med og uden valg
      picks[m.id] = fixed[m.id] ?? (u < p1 ? "1" : u < p1 + px ? "X" : "2");
    });
    const s = simulate(data, picks);
    const pts = new Map(s.clubPoints);
    const reached = new Map<string, number>();
    if (knockout) for (const comp of COMPS) {
      const t = s.tables[comp];
      if (t.length >= 24) playKnockout([...t].sort((x, y) => x.position - y.position).map((r) => r.id), comp, str, rand, pts, reached);
    }
    const ranked = knockout ? rankFromClubPoints(data, pts) : s.associations;
    for (const a of ranked) {
      rankCount.get(a.code)![a.rank]++;
      totals.get(a.code)!.push(a.total);
    }
    for (const comp of COMPS) for (const row of s.tables[comp]) {
      const c = clubAgg.get(row.id);
      if (!c) continue;
      c.comp = comp; c.pos += row.position;
      if (row.position <= 8) c.top8++;
      if (row.position <= 24) c.top24++;
      c.pts += (pts.get(row.id) ?? 0) - (basePts.get(row.id) ?? 0);
      const rr = reached.get(row.id) ?? 0;
      for (let k = 1; k <= rr; k++) c.ko[k - 1]++;
    }
  }

  const associations: AssociationForecast[] = data.associations.map((a) => {
    const cnt = rankCount.get(a.code)!;
    const rankProbs: Record<string, number> = {};
    let best = 0, mode = a.rank, exp = 0, cum = 0, bestRank = 0, worstRank = 0;
    cnt.forEach((c, rank) => {
      if (!c) return;
      rankProbs[rank] = r3(c / runs);
      if (c > best) { best = c; mode = rank; }
      exp += (rank * c) / runs;
      cum += c / runs;
      if (!bestRank && cum >= 0.01) bestRank = rank;
      if (!worstRank && cum >= 0.99) worstRank = rank;
    });
    const t = totals.get(a.code)!.sort((x, y) => x - y);
    const up = cnt.slice(1, a.rank).reduce((x, y) => x + y, 0) / runs;
    const down = cnt.slice(a.rank + 1).reduce((x, y) => x + y, 0) / runs;
    return { code: a.code, currentRank: a.rank, rankProbs, mostLikelyRank: mode, expectedRank: r3(exp),
      bestRank, worstRank, expectedTotal: r3(t.reduce((x, y) => x + y, 0) / runs),
      totalP10: r3(quantile(t, 0.1)), totalP90: r3(quantile(t, 0.9)), pUp: r3(up), pDown: r3(down) };
  }).sort((x, y) => x.expectedRank - y.expectedRank);

  const clubs: ClubForecast[] = [...clubAgg.entries()].map(([id, c]) => ({
    id, comp: c.comp, expectedPoints: r3(c.pts / runs), pTop8: r3(c.top8 / runs), pTop24: r3(c.top24 / runs),
    expectedPosition: r3(c.pos / runs),
    pR16: r3(c.ko[0] / runs), pQF: r3(c.ko[1] / runs), pSF: r3(c.ko[2] / runs), pFinal: r3(c.ko[3] / runs), pWin: r3(c.ko[4] / runs),
  }));
  return { runs, seed, matches: open.length, bookmakerMatches: open.filter((m) => m.odds?.source === "bookmakers").length,
    associations, clubs };
}

/** Gennemsnitlig sandsynlighed pr. valgt udfald (geometrisk gennemsnit); null uden valg med sandsynlighed. */
export function picksLikelihood(matches: ForecastMatch[], picks: Record<string, Pick>) {
  let logSum = 0, n = 0;
  for (const m of matches) {
    const pick = picks[m.id];
    if (!pick || m.homeGoals != null || !m.odds) continue;
    logSum += Math.log(Math.max(m.odds.probs[pick === "1" ? 0 : pick === "X" ? 1 : 2], 1e-6)); n++;
  }
  return n ? { picks: n, perMatch: r3(Math.exp(logSum / n)) } : null;
}

export type Realism = "likely" | "possible" | "unlikely" | "miracle";
/** Samme grænser som artikelforslagene: sandsynligt >= 40 %, muligt 10-40 %, usandsynligt 2-10 %, mirakel < 2 %. */
export function realismLabel(p: number): Realism {
  return p >= 0.4 ? "likely" : p >= 0.1 ? "possible" : p >= 0.02 ? "unlikely" : "miracle";
}

/**
 * Hvor realistisk er scenariets udfald for et land? `fc` er prognosen UDEN valg og uden knockout
 * (forecast(data, runs, seed, false)), så den måler det samme som simulatoren: placeringen efter ligafasen.
 * Bedre end det mest sandsynlige: chancen for at ende på `rank` eller bedre. Dårligere: `rank` eller dårligere.
 */
export function outcomeRealism(fc: Forecast, code: string, rank: number) {
  const a = fc.associations.find((x) => x.code === code);
  if (!a) return null;
  const p = (pred: (r: number) => boolean) =>
    Object.entries(a.rankProbs).reduce((t, [r, v]) => t + (pred(Number(r)) ? v : 0), 0);
  const chance = rank < a.mostLikelyRank ? p((r) => r <= rank) : rank > a.mostLikelyRank ? p((r) => r >= rank) : a.rankProbs[rank] ?? 0;
  return { chance: r3(chance), label: realismLabel(chance) };
}

/**
 * Simulatorens rangliste inkl. forventet placeringsbonus. `simulate` lægger først bonussen til, når en
 * turnerings ligafase er helt udfyldt; her lægges den forventede bonus til for de turneringer, der ikke er.
 * Valgte kampe ligger fast, de øvrige trækkes med 1X2-sandsynlighederne (samme tilfældigheder som `forecast`),
 * og hver klubs bonus (placering, inkl. 1/8-finalebonus) tages som gennemsnit over kørslerne.
 * Kun bonussen er forventet: point fra kampe, brugeren ikke har valgt, regnes ikke med.
 */
export function simulateWithExpectedBonus(data: SiteData & { leaguePhase: ForecastMatch[] },
  fixed: Record<string, Pick> = {}, runs = 2000, seed = 20261216): {
  associations: (RankedAssociation & { expectedBonus: number })[]; bonusApplied: Record<Comp, boolean>;
} {
  const s = simulate(data, fixed);
  const pending = COMPS.filter((c) => !s.bonusApplied[c] && s.tables[c].length > 0);
  const bonusSum = new Map<string, number>();
  if (pending.length) {
    const open = data.leaguePhase.filter((m) => m.homeGoals == null);
    const probs = open.map((m) => m.odds?.probs ?? [0.4, 0.27, 0.33]);
    const rand = rng(seed);
    for (let r = 0; r < runs; r++) {
      const picks: Record<string, Pick> = {};
      open.forEach((m, i) => {
        const u = rand(), [p1, px] = probs[i];
        picks[m.id] = fixed[m.id] ?? (u < p1 ? "1" : u < p1 + px ? "X" : "2");
      });
      const sim = simulate(data, picks);
      for (const comp of pending) for (const row of sim.tables[comp])
        bonusSum.set(row.id, (bonusSum.get(row.id) ?? 0) + positionBonus(comp, row.position));
    }
  }
  const pts = new Map(s.clubPoints);
  for (const [id, b] of bonusSum) pts.set(id, (pts.get(id) ?? 0) + b / runs);
  const ranked = rankFromClubPoints(data, pts);
  const before = new Map(s.associations.map((a) => [a.code, a.total]));
  return {
    associations: ranked.map((a) => ({ ...a, expectedBonus: r3(a.total - (before.get(a.code) ?? a.total)) })),
    bonusApplied: s.bonusApplied,
  };
}
