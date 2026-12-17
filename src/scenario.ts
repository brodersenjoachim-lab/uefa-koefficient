// Scenarie-motor: simulator (1X2 på resterende ligafasekampe) og "maks. potentiale".
// Filen er selvstændig (ingen imports), så den kan kopieres direkte ind i websitet.
// Input er formatet i data/site-data.json.

export type Comp = "UCL" | "UEL" | "UECL";
export type Pick = "1" | "X" | "2";

export interface SiteAssociation {
  code: string; name: string; rank: number;
  seasons: Record<string, number>; total: number; teamsTotal: number; teamsActive: number;
}
export interface SiteClub {
  id: string; name: string; short: string; association: string;
  competition: Comp; active: boolean; points: number;
}
export interface LeagueMatch {
  id: string; competition: Comp; date: string | null;
  home: string; away: string; homeGoals: number | null; awayGoals: number | null;
}
export interface SiteData {
  season: string; associations: SiteAssociation[]; clubs: SiteClub[]; leaguePhase: LeagueMatch[];
}

export const COMPS: Comp[] = ["UCL", "UEL", "UECL"];
export const KO_BONUS: Record<Comp, number> = { UCL: 1.5, UEL: 1, UECL: 0.5 };
const WIN = 2, DRAW = 1; // kamppoint i hovedturneringen

export function positionBonus(comp: Comp, pos: number): number {
  if (pos > 24 || pos < 1) return 0;
  if (comp === "UECL") return pos >= 9 ? (25 - pos) * 0.125 : 2 + (9 - pos) * 0.25;
  return (25 - pos) * 0.25;
}
export const truncate3 = (x: number) => Math.floor(x * 1000 + 1e-9) / 1000;
const round3 = (x: number) => Math.round(x * 1000) / 1000;

/** Pladser i 2028/29 [CL, EL, ECL] ud fra placering på ranglisten efter 2026/27. */
export function placesFor(rank: number, code: string): [number, number, number] {
  if (code === "LIE") return [0, 0, 1];
  if (rank <= 5) return [4, 2, 1];
  if (rank === 6) return [3, 2, 1];
  if (rank <= 12) return [2, 2, 1];
  if (rank <= 15) return [2, 1, 2];
  if (rank <= 33) return [1, 1, 2];
  if (rank <= 50) return [1, 0, 3];
  return [1, 0, 2];
}

/** Resultat af en kamp: spillet resultat, ellers brugerens 1X2 (1-0, 1-1, 0-1), ellers null. */
function scoreOf(m: LeagueMatch, picks: Record<string, Pick>): [number, number] | null {
  if (m.homeGoals != null && m.awayGoals != null) return [m.homeGoals, m.awayGoals];
  const p = picks[m.id];
  if (p === "1") return [1, 0];
  if (p === "X") return [1, 1];
  if (p === "2") return [0, 1];
  return null;
}

export interface TableRow { id: string; played: number; remaining: number; w: number; d: number; l: number; gf: number; ga: number; awayGf: number; awayW: number; pts: number; position: number }

/** Ligafasestilling. Tiebreak (forenklet): point, målforskel, mål, udebanemål, sejre, udesejre. */
export function leagueTable(matches: LeagueMatch[], comp: Comp, picks: Record<string, Pick> = {}, official?: string[]): TableRow[] {
  const rows = new Map<string, TableRow>();
  const row = (id: string) => rows.get(id) ?? rows.set(id, { id, played: 0, remaining: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, awayGf: 0, awayW: 0, pts: 0, position: 0 }).get(id)!;
  for (const m of matches) {
    if (m.competition !== comp) continue;
    const h = row(m.home), a = row(m.away), s = scoreOf(m, picks);
    if (!s) { h.remaining++; a.remaining++; continue; }
    const [hg, ag] = s;
    h.played++; a.played++; h.gf += hg; h.ga += ag; a.gf += ag; a.ga += hg; a.awayGf += ag;
    if (hg > ag) { h.w++; a.l++; h.pts += 3; } else if (hg < ag) { a.w++; a.awayW++; h.l++; a.pts += 3; } else { h.d++; a.d++; h.pts++; a.pts++; }
  }
  const t = [...rows.values()].sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf || y.awayGf - x.awayGf || y.w - x.w || y.awayW - x.awayW || x.id.localeCompare(y.id));
  // Færdigspillet ligafase uden egne valg: brug den officielle stilling (UEFA's fulde tiebreak).
  if (official && official.length === t.length && t.every((r) => r.remaining === 0) &&
      matches.every((m) => m.competition !== comp || !picks[m.id]) && official.every((id) => rows.has(id))) {
    const order = official.map((id) => rows.get(id)!);
    order.forEach((r, i) => (r.position = i + 1));
    return order;
  }
  t.forEach((r, i) => (r.position = i + 1));
  return t;
}

function officialOrder(data: SiteData, comp: Comp): string[] | undefined {
  const t = (data as any).leagueTables?.[comp];
  return t?.complete ? t.order : undefined;
}

export interface RankedAssociation {
  code: string; name: string; season: number; total: number; rank: number;
  baseRank: number; seasonGain: number; places2028: [number, number, number];
}

/** UEFA-tiebreak ved lige total: højeste koefficient i seneste sæson, derefter sæsonen før osv. */
function rankAssociations(rows: { code: string; total: number; seasonsDesc: number[] }[]): Map<string, number> {
  const s = [...rows].sort((a, b) => {
    if (b.total !== a.total) return b.total - a.total;
    for (let i = 0; i < a.seasonsDesc.length; i++) if (b.seasonsDesc[i] !== a.seasonsDesc[i]) return b.seasonsDesc[i] - a.seasonsDesc[i];
    return a.code.localeCompare(b.code);
  });
  return new Map(s.map((r, i) => [r.code, i + 1]));
}

function seasonKeys(data: SiteData, a: SiteAssociation) {
  const keys = Object.keys(a.seasons).sort();
  const cur = keys[keys.length - 1];
  return { cur, prev: keys.slice(-5, -1) };
}

/**
 * Simulator: anvender 1X2 på resterende ligafasekampe og genberegner sæson, total og placering.
 * Placeringsbonus for ligafasen lægges til, når alle kampe i en turnering er afgjort (spillet eller valgt).
 */
export function simulate(data: SiteData, picks: Record<string, Pick>) {
  const clubPts = new Map(data.clubs.map((c) => [c.id, c.points]));
  const bonusApplied: Record<Comp, boolean> = { UCL: false, UEL: false, UECL: false };
  for (const m of data.leaguePhase) {
    if (m.homeGoals != null) continue; // allerede med i klubbens point
    const s = scoreOf(m, picks);
    if (!s) continue;
    const [hg, ag] = s;
    clubPts.set(m.home, (clubPts.get(m.home) ?? 0) + (hg > ag ? WIN : hg === ag ? DRAW : 0));
    clubPts.set(m.away, (clubPts.get(m.away) ?? 0) + (ag > hg ? WIN : hg === ag ? DRAW : 0));
  }
  const tables = {} as Record<Comp, TableRow[]>;
  for (const comp of COMPS) {
    const t = leagueTable(data.leaguePhase, comp, picks, officialOrder(data, comp));
    tables[comp] = t;
    if (t.length && t.every((r) => r.remaining === 0)) {
      bonusApplied[comp] = true;
      // Placeringsbonus til alle, og 1/8-finalebonus til nr. 1-8, som er videre, når ligafasen er slut
      for (const r of t) clubPts.set(r.id, (clubPts.get(r.id) ?? 0) + positionBonus(comp, r.position) + (r.position <= 8 ? KO_BONUS[comp] : 0));
    }
  }
  return { associations: rankFromClubPoints(data, clubPts), tables, bonusApplied, clubPoints: clubPts };
}

/**
 * Udelukkede lande (Rusland) har ingen klubber, men UEFA giver dem en fast sæsonkoefficient, når sæsonen er
 * slut: samme værdi som sæsonen før. Undervejs i sæsonen står de på 0. Returnerer værdien, eller undefined.
 */
export function fixedSeasonEnd(data: SiteData, a: SiteAssociation): number | undefined {
  if (a.code !== "RUS" || a.teamsTotal) return undefined;
  const { prev } = seasonKeys(data, a);
  return prev.length ? a.seasons[prev[prev.length - 1]] : undefined;
}

/**
 * Landenes sæson, total og placering ud fra klubpoint (bruges af simulate og Monte Carlo-prognosen).
 * @param seasonEnd Ranglisten efter hele sæsonen: udelukkede lande får deres faste værdi (fixedSeasonEnd).
 */
export function rankFromClubPoints(data: SiteData, clubPts: Map<string, number>, seasonEnd = false): RankedAssociation[] {
  const sum = new Map<string, number>();
  for (const c of data.clubs) sum.set(c.association, (sum.get(c.association) ?? 0) + (clubPts.get(c.id) ?? 0));
  const rows = data.associations.map((a) => {
    const { cur, prev } = seasonKeys(data, a);
    const fixed = seasonEnd ? fixedSeasonEnd(data, a) : undefined;
    const season = fixed ?? (a.teamsTotal ? truncate3((sum.get(a.code) ?? 0) / a.teamsTotal) : 0);
    const total = round3(prev.reduce((t, k) => t + a.seasons[k], 0) + season);
    return { a, season, total, seasonsDesc: [season, ...prev.map((k) => a.seasons[k]).reverse()], cur };
  });
  const ranks = rankAssociations(rows.map((r) => ({ code: r.a.code, total: r.total, seasonsDesc: r.seasonsDesc })));
  return rows.map((r) => {
    const rank = ranks.get(r.a.code)!;
    return { code: r.a.code, name: r.a.name, season: r.season, total: r.total, rank, baseRank: r.a.rank,
      seasonGain: round3(r.season - r.a.seasons[r.cur]), places2028: placesFor(rank, r.a.code) };
  }).sort((x, y) => x.rank - y.rank);
}

export interface Potential {
  code: string; name: string; rank: number; total: number;
  minTotal: number; maxTotal: number; maxSeason: number; maxGain: number;
  bestRank: number; worstRank: number; activeClubs: number; remainingMatches: number;
}

/**
 * Teoretisk maks./min. for hvert land i resten af sæsonen.
 * Maks.: alle aktive klubber vinder alle resterende kampe, opnår bedst mulige ligafaseplacering
 * og vinder alle knockoutkampe (playoff 2 + 1/8 2 + KF 2 + SF 2 + finale 1). Klubber fra samme land
 * kan i virkeligheden møde hinanden, så tallet er et loft, ikke en prognose.
 * Min.: ingen flere point, men sikker placeringsbonus (og 1/8-finalebonus hvis top 8 er sikret) medregnes.
 * Bedste placering: landet når sit maks., alle andre bliver på min. Værste: omvendt.
 */
/**
 * Højst mulige ekstra klubpoint for et lands klubber i én turnering, samlet. Klubberne får hver sin
 * ligafaseplacering, og i knockoutfasen kan de ikke alle gå videre: når der er flere af landets klubber
 * end dobbeltkampe i en runde, må nogle møde hinanden, og kun én går videre fra hvert indbyrdes opgør
 * (kun to kan nå finalen, kun én kan vinde). Landet undgår indbyrdes opgør så længe som muligt.
 */
function maxForAssociation(comp: Comp, rows: { remaining: number; bestPos: number; worstPos: number }[], internalMatches: number): number {
  if (!rows.length) return 0;
  const league = WIN * (rows.reduce((t, r) => t + r.remaining, 0) - internalMatches);
  const choices = rows.map((r) => {
    const c = [r.bestPos];
    if (r.bestPos <= 8 && r.worstPos >= 9) c.push(9); // playoffvejen kan give flere point end top 8
    return c;
  });
  let best = 0;
  const combos = choices.reduce<number[][]>((acc, c) => acc.flatMap((a) => c.map((x) => [...a, x])), [[]]);
  for (const combo of combos) {
    // Forskellige placeringer: to klubber fra samme land kan ikke begge blive nr. 1.
    const order = combo.map((pos, i) => ({ pos, i })).sort((a, b) => a.pos - b.pos);
    const taken = new Set<number>();
    let ok = true, bonus = 0, top8 = 0, playoff = 0;
    for (const o of order) {
      let pos = o.pos;
      while (taken.has(pos)) pos++;
      if (pos > rows[o.i].worstPos) { ok = false; break; }
      taken.add(pos);
      bonus += positionBonus(comp, pos);
      if (pos <= 8) top8++; else if (pos <= 24) playoff++;
    }
    if (!ok) continue;
    let pts = 0;
    // Playoff: 8 dobbeltkampe. Vinderne og top 8 får 1/8-finalebonus.
    const poAdv = playoff - Math.max(0, playoff - 8);
    pts += poAdv * 2 * WIN;
    let alive = top8 + poAdv;
    bonus += alive * KO_BONUS[comp];
    for (const [ties, legs, bonusNext] of [[8, 2, true], [4, 2, true], [2, 2, true], [1, 1, false]] as const) {
      const adv = alive - Math.max(0, alive - ties);
      pts += adv * legs * WIN;
      if (bonusNext) bonus += adv * KO_BONUS[comp];
      alive = adv;
    }
    best = Math.max(best, pts + bonus);
  }
  return league + best;
}

export function potential(data: SiteData): Potential[] {
  const tables = Object.fromEntries(COMPS.map((c) => [c, leagueTable(data.leaguePhase, c, {}, officialOrder(data, c))])) as Record<Comp, TableRow[]>;
  const clubById = new Map(data.clubs.map((c) => [c.id, c]));
  const maxAssoc = new Map<string, number>(), minAdd = new Map<string, number>(), remaining = new Map<string, number>();
  for (const comp of COMPS) {
    const t = tables[comp];
    const groups = new Map<string, { remaining: number; bestPos: number; worstPos: number }[]>();
    for (const r of t) {
      const club = clubById.get(r.id);
      if (!club) continue;
      const myMax = r.pts + 3 * r.remaining;
      const done = t.every((o) => o.remaining === 0); // færdigspillet: placeringen ligger fast
      const bestPos = done ? r.position : 1 + t.filter((o) => o.id !== r.id && o.pts > myMax).length;
      const worstPos = done ? r.position : 1 + t.filter((o) => o.id !== r.id && o.pts + 3 * o.remaining >= r.pts).length;
      const g = groups.get(club.association) ?? [];
      g.push({ remaining: r.remaining, bestPos, worstPos });
      groups.set(club.association, g);
      minAdd.set(r.id, positionBonus(comp, worstPos) + (worstPos <= 8 ? KO_BONUS[comp] : 0));
      remaining.set(club.association, (remaining.get(club.association) ?? 0) + r.remaining);
    }
    const assocOf = (id: string) => clubById.get(id)?.association;
    for (const [code, rows] of groups) {
      const internal = data.leaguePhase.filter((m) => m.competition === comp && m.homeGoals == null
        && assocOf(m.home) === code && assocOf(m.away) === code).length;
      maxAssoc.set(code, (maxAssoc.get(code) ?? 0) + maxForAssociation(comp, rows, internal));
    }
  }
  const sums = new Map<string, { cur: number; max: number; min: number; active: number }>();
  for (const c of data.clubs) {
    const s = sums.get(c.association) ?? { cur: 0, max: 0, min: 0, active: 0 };
    s.cur += c.points; s.max += c.points; s.min += c.points + (minAdd.get(c.id) ?? 0);
    if (c.active) s.active++;
    sums.set(c.association, s);
  }
  for (const [code, add] of maxAssoc) { const s = sums.get(code); if (s) s.max += add; }
  const rows = data.associations.map((a) => {
    const { prev } = seasonKeys(data, a);
    const base = prev.reduce((t, k) => t + a.seasons[k], 0);
    const s = sums.get(a.code) ?? { cur: 0, max: 0, min: 0, active: 0 };
    const div = a.teamsTotal || 1;
    // Potentialet gælder slutningen af sæsonen: udelukkede lande får deres faste værdi
    const fixed = fixedSeasonEnd(data, a);
    const maxSeason = fixed ?? truncate3(s.max / div), minSeason = fixed ?? truncate3(s.min / div);
    return { a, maxSeason, minTotal: round3(base + minSeason), maxTotal: round3(base + maxSeason), active: s.active };
  });
  return rows.map((r) => {
    const best = 1 + rows.filter((o) => o !== r && o.minTotal > r.maxTotal).length;
    const worst = 1 + rows.filter((o) => o !== r && o.maxTotal >= r.minTotal).length;
    return { code: r.a.code, name: r.a.name, rank: r.a.rank, total: r.a.total, minTotal: r.minTotal, maxTotal: r.maxTotal,
      maxSeason: r.maxSeason, maxGain: round3(r.maxTotal - r.a.total), bestRank: best, worstRank: worst,
      activeClubs: r.active, remainingMatches: remaining.get(r.a.code) ?? 0 };
  }).sort((x, y) => x.rank - y.rank);
}

/**
 * Sikret bonus: den placeringsbonus (og evt. 1/8-finalebonus), hver klub matematisk er sikret
 * ud fra sin værste mulige slutplacering i ligafasen. Lægges først officielt til, når ligafasen
 * er færdig; her vises den adskilt fra de officielle point. Konservativ: ved mulig pointlighed
 * regnes med, at klubben taber.
 */
export interface SecuredClub { id: string; comp: Comp; worstPos: number; positionBonus: number; r16Bonus: number; total: number }
export interface SecuredAssociation { code: string; points: number; seasonEffect: number; clubs: SecuredClub[] }
export function securedBonus(data: SiteData): SecuredAssociation[] {
  const clubById = new Map(data.clubs.map((c) => [c.id, c]));
  const byAssoc = new Map<string, SecuredClub[]>();
  for (const comp of COMPS) {
    const t = leagueTable(data.leaguePhase, comp, {}, officialOrder(data, comp));
    if (!t.length || t.every((r) => r.remaining === 0)) continue; // afgjort: bonus lægges til som normalt
    for (const r of t) {
      const club = clubById.get(r.id);
      if (!club) continue;
      const worstPos = 1 + t.filter((o) => o.id !== r.id && o.pts + 3 * o.remaining >= r.pts).length;
      const pb = positionBonus(comp, worstPos);
      const r16 = worstPos <= 8 ? KO_BONUS[comp] : 0;
      if (pb + r16 <= 0) continue;
      const list = byAssoc.get(club.association) ?? [];
      list.push({ id: r.id, comp, worstPos, positionBonus: pb, r16Bonus: r16, total: pb + r16 });
      byAssoc.set(club.association, list);
    }
  }
  return data.associations.map((a) => {
    const clubs = byAssoc.get(a.code) ?? [];
    const points = round3(clubs.reduce((t, c) => t + c.total, 0));
    const cur = data.clubs.filter((c) => c.association === a.code).reduce((t, c) => t + c.points, 0);
    const div = a.teamsTotal || 1;
    const seasonEffect = round3(truncate3((cur + points) / div) - truncate3(cur / div));
    return { code: a.code, points, seasonEffect, clubs };
  });
}

/** Point en klub giver sit land pr. resultat (til "hvad er kampen værd"). */
export function matchValue(data: SiteData, m: LeagueMatch) {
  const div = (id: string) => data.associations.find((a) => a.code === data.clubs.find((c) => c.id === id)?.association)?.teamsTotal || 1;
  return { homeWin: round3(WIN / div(m.home)), homeDraw: round3(DRAW / div(m.home)), awayWin: round3(WIN / div(m.away)), awayDraw: round3(DRAW / div(m.away)) };
}
