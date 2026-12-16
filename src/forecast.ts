// Monte Carlo-prognose: spiller de resterende ligafasekampe mange gange med 1X2-sandsynligheder
// (bookmakerkonsensus hvor vi har den, ellers reservemodellen) og tæller, hvor ofte hvert land
// ender på hver placering. Knockoutrunder er endnu ikke med, så tallene er "efter ligafasen".
import { simulate, COMPS, type SiteData, type Pick, type LeagueMatch, type Comp } from "./scenario.ts";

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
  id: string; comp: Comp; expectedPoints: number;
  pTop8: number; pTop24: number; expectedPosition: number;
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

export function forecast(data: SiteData & { leaguePhase: ForecastMatch[] }, runs = 10000, seed = 20261216): Forecast {
  const open = data.leaguePhase.filter((m) => m.homeGoals == null);
  const probs = open.map((m) => m.odds?.probs ?? [0.4, 0.27, 0.33]);
  const rand = rng(seed);
  const n = data.associations.length;
  const rankCount = new Map(data.associations.map((a) => [a.code, new Array<number>(n + 1).fill(0)]));
  const totals = new Map(data.associations.map((a) => [a.code, [] as number[]]));
  const clubIds = new Set(data.leaguePhase.flatMap((m) => [m.home, m.away]));
  const clubAgg = new Map([...clubIds].map((id) => [id, { pts: 0, top8: 0, top24: 0, pos: 0, comp: "UCL" as Comp }]));
  const base = simulate(data, {});
  const basePts = base.clubPoints;

  for (let r = 0; r < runs; r++) {
    const picks: Record<string, Pick> = {};
    open.forEach((m, i) => {
      const u = rand(), [p1, px] = probs[i];
      picks[m.id] = u < p1 ? "1" : u < p1 + px ? "X" : "2";
    });
    const s = simulate(data, picks);
    for (const a of s.associations) {
      rankCount.get(a.code)![a.rank]++;
      totals.get(a.code)!.push(a.total);
    }
    for (const comp of COMPS) for (const row of s.tables[comp]) {
      const c = clubAgg.get(row.id);
      if (!c) continue;
      c.comp = comp; c.pos += row.position;
      if (row.position <= 8) c.top8++;
      if (row.position <= 24) c.top24++;
      c.pts += (s.clubPoints.get(row.id) ?? 0) - (basePts.get(row.id) ?? 0);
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
  }));
  return { runs, seed, matches: open.length, bookmakerMatches: open.filter((m) => m.odds?.source === "bookmakers").length,
    associations, clubs };
}
