import {
  type Competition,
  type KnockoutRound,
  KNOCKOUT_ROUNDS,
  KNOCKOUT_ROUND_BONUS,
  MATCH_POINTS,
  PARTICIPATION_BONUS,
  SINGLE_LEG_POINTS,
  leaguePositionBonus,
  truncate3,
} from "./rules.ts";

export interface Club {
  id: string;
  name: string;
  association: string; // fx "DEN"
}

export type Phase = "qualifying" | "main";

export interface Match {
  id: string;
  competition: Competition;
  phase: Phase; // kvalifikation og playoff = "qualifying"
  homeClubId: string;
  awayClubId: string;
  homeGoals: number | null; // null = ikke spillet
  awayGoals: number | null;
  singleLeg?: boolean; // D.7: kun én kamp, ikke finalen
  wentToExtraTime?: boolean;
  isFinal?: boolean;
}

export interface ClubSeasonProgress {
  clubId: string;
  // Turneringer hvor klubben deltog i ligafasen, med slutplacering (null = ikke færdig)
  leaguePhase?: { competition: Competition; position: number | null }[];
  // Højeste knockoutrunde nået pr. turnering
  knockout?: { competition: Competition; reached: KnockoutRound }[];
}

export interface SeasonInput {
  season: string; // fx "2026/27"
  clubs: Club[];
  matches: Match[];
  progress: ClubSeasonProgress[];
  // Antal klubber pr. land, som landet var berettiget til (bruges hvis en klub blev udelukket)
  entitledClubs?: Record<string, number>;
}

export interface ClubSeasonPoints {
  clubId: string;
  matchPoints: number;
  bonusPoints: number;
  total: number;
}

export function matchPointsFor(match: Match, clubId: string): number {
  if (match.homeGoals === null || match.awayGoals === null) return 0;
  const isHome = match.homeClubId === clubId;
  if (!isHome && match.awayClubId !== clubId) return 0;
  const own = isHome ? match.homeGoals : match.awayGoals;
  const opp = isHome ? match.awayGoals : match.homeGoals;

  if (match.singleLeg && !match.isFinal) {
    const t = SINGLE_LEG_POINTS[match.phase];
    if (own > opp) return t.winRegularOrExtra;
    if (own < opp) return t.lossRegularOrExtra;
    return match.wentToExtraTime ? t.drawAfterExtra : MATCH_POINTS[match.phase].draw;
  }
  const t = MATCH_POINTS[match.phase];
  if (own > opp) return t.win;
  if (own < opp) return t.loss;
  return t.draw;
}

export function bonusPointsFor(p: ClubSeasonProgress): number {
  let bonus = 0;
  for (const lp of p.leaguePhase ?? []) {
    bonus += PARTICIPATION_BONUS[lp.competition];
    if (lp.position !== null) bonus += leaguePositionBonus(lp.competition, lp.position);
  }
  for (const ko of p.knockout ?? []) {
    const roundsReached = KNOCKOUT_ROUNDS.indexOf(ko.reached) + 1;
    bonus += roundsReached * KNOCKOUT_ROUND_BONUS[ko.competition];
  }
  return bonus;
}

export function clubSeasonPoints(input: SeasonInput): ClubSeasonPoints[] {
  const progress = new Map(input.progress.map((p) => [p.clubId, p]));
  return input.clubs.map((club) => {
    let matchPoints = 0;
    for (const m of input.matches) matchPoints += matchPointsFor(m, club.id);
    const p = progress.get(club.id);
    const bonusPoints = p ? bonusPointsFor(p) : 0;
    return { clubId: club.id, matchPoints, bonusPoints, total: matchPoints + bonusPoints };
  });
}

export interface AssociationSeason {
  association: string;
  clubCount: number;
  totalPoints: number;
  coefficient: number; // trunkeret til 3 decimaler
}

export function associationSeason(input: SeasonInput): AssociationSeason[] {
  const clubPts = new Map(clubSeasonPoints(input).map((c) => [c.clubId, c.total]));
  const byAssoc = new Map<string, { clubs: number; pts: number }>();
  for (const club of input.clubs) {
    const a = byAssoc.get(club.association) ?? { clubs: 0, pts: 0 };
    a.clubs += 1;
    a.pts += clubPts.get(club.id) ?? 0;
    byAssoc.set(club.association, a);
  }
  return [...byAssoc.entries()]
    .map(([association, a]) => {
      const divisor = Math.max(a.clubs, input.entitledClubs?.[association] ?? 0);
      return {
        association,
        clubCount: divisor,
        totalPoints: a.pts,
        coefficient: truncate3(a.pts / divisor),
      };
    })
    .sort((x, y) => y.coefficient - x.coefficient);
}

export interface FiveYearRow {
  association: string;
  seasons: Record<string, number>;
  total: number;
  rank: number;
}

// Lægger de seneste fem sæsoner sammen. seasons: sæson -> land -> sæsonkoefficient.
export function fiveYearRanking(
  seasons: Record<string, Record<string, number>>,
  tiebreak?: (a: string, b: string) => number,
): FiveYearRow[] {
  const keys = Object.keys(seasons).sort().slice(-5);
  const assocs = new Set(keys.flatMap((k) => Object.keys(seasons[k])));
  const rows = [...assocs].map((association) => {
    const s: Record<string, number> = {};
    let total = 0;
    for (const k of keys) {
      const v = seasons[k][association] ?? 0;
      s[k] = v;
      total += v;
    }
    return { association, seasons: s, total: truncate3(total), rank: 0 };
  });
  rows.sort((a, b) => b.total - a.total || (tiebreak ? tiebreak(a.association, b.association) : 0));
  rows.forEach((r, i) => (r.rank = i + 1));
  return rows;
}
