// Faktamotor til content: regner vinkler ud for et fokusland før/efter en kamprunde.
// Alle tal i artiklerne skal komme herfra (aldrig fra fri tekst), så de kan kontrolleres.
// Input: data/site-data.json. Bygger på src/scenario.ts.
import { accessFor, accessChanges } from "./access.ts";
import { simulate, leagueTable, positionBonus, placesFor, potential, type SiteData, type LeagueMatch, type Pick, type Comp } from "../scenario.ts";

export interface ContentData extends SiteData {
  asOf?: string; generatedAt?: string;
  associations: (SiteData["associations"][number] & { nameEn?: string; places2028?: number[]; rankBeforeRound?: number })[];
  clubs: (SiteData["clubs"][number] & { shortDa?: string; seasonRank?: number })[];
  leaguePhase: (LeagueMatch & { time?: string })[];
  lastRound?: { from: string; to: string; matches: number } | null;
}

const KO_SPOT: Record<Comp, string> = { UCL: "Champions League", UEL: "Europa League", UECL: "Conference League" };
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86400000;

/** Næste kamprunde: uafgjorte ligafasekampe fra første kommende spilledag og 3 dage frem. */
export function nextRound(data: ContentData) {
  const open = data.leaguePhase.filter((m) => m.homeGoals == null && m.date).sort((a, b) => a.date!.localeCompare(b.date!));
  if (!open.length) return null;
  const from = open[0].date!;
  const matches = open.filter((m) => days(from, m.date!) <= 3);
  return { from, to: matches[matches.length - 1].date!, matches };
}

function names(data: ContentData) {
  const club = new Map(data.clubs.map((c) => [c.id, c]));
  const assoc = new Map(data.associations.map((a) => [a.code, a]));
  return {
    // Danske klubber med dansk kortnavn (FC København), udenlandske med fuldt navn
    club: (id: string) => { const c = club.get(id); if (!c) return id.split(":")[1]; return c.association === "DEN" ? (c.shortDa ?? c.name) : c.name; },
    assocOf: (id: string) => club.get(id)?.association ?? id.split(":")[0],
    country: (code: string) => assoc.get(code)?.name ?? code,
    teams: (code: string) => assoc.get(code)?.teamsTotal || 1,
  };
}

/** Placeringsinterval i ligafasen efter runden, hvis klubben får W/D/L (kun point, målforskel ignoreres). */
function positionRange(table: ReturnType<typeof leagueTable>, id: string, add: number, remainingAfter: number) {
  const me = table.find((r) => r.id === id)!;
  const my = me.pts + add;
  const others = table.filter((r) => r.id !== id);
  // Uden flere kampe for klubben selv: andre kan få op til 3 pr. resterende kamp
  const best = 1 + others.filter((o) => o.pts > my + 3 * remainingAfter).length;
  const worst = 1 + others.filter((o) => o.pts + 3 * o.remaining >= my).length;
  return { points: my, best, worst };
}

function describeZone(comp: Comp, best: number, worst: number, final: boolean) {
  const zone = (p: number) => (p <= 8 ? "top8" : p <= 24 ? "playoff" : "out");
  if (!final) return { zone: zone(best) === zone(worst) ? zone(best) : "open" };
  return { zone: zone(best) === zone(worst) ? zone(best) : "open", koSpot: KO_SPOT[comp] };
}

export interface PreviewFacts {
  type: "round-preview"; focus: string; focusName: string; season: string; generatedAt: string; dataAsOf?: string;
  round: { from: string; to: string; matchCount: number; competitions: Comp[]; finalLeagueRound: Comp[] };
  country: { rank: number; total: number; season: number; places2028: number[]; teamsTotal: number; activeTeams: number;
    pointsPerWin: number; pointsPerDraw: number };
  neighbours: { code: string; name: string; rank: number; total: number; gap: number; teamsTotal: number; clubsInRound: number;
    /** Klubber der stadig spiller ligafase efter denne runde: placering nu og kampe tilbage (efter runden) */
    clubsLater: { club: string; competition: Comp; tablePosition: number; tablePoints: number; matchesLeftAfterRound: number }[];
    potentialMaxTotal: number; potentialMinTotal: number; pointsPerWin: number }[];
  clubMatches: { id: string; club: string; opponent: string; opponentCountry: string; home: boolean; competition: Comp; date: string; time?: string;
    tablePosition: number; tablePoints: number;
    outcomes: { result: "W" | "D" | "L"; countryPoints: number; positionBest: number; positionWorst: number; zone: string;
      bonusCountryPointsMin: number; bonusCountryPointsMax: number }[] }[];
  rivalMatches: { matchId: string; competition: Comp; date: string; time?: string; home: string; homeCountry: string; away: string; awayCountry: string;
    cheerFor: "home" | "away" | "draw"; reason: string }[];
  scenarios: { name: "best" | "allWin" | "worst"; rank: number; total: number; season: number; places2028: number[]; passed: string[]; passedBy: string[] }[];
  potential: { maxTotal: number; minTotal: number; bestRank: number; worstRank: number };
  /** Hvad placeringer omkring fokuslandet betyder i pladser i 2028/29 [CL, EL, ECL] */
  placesByRank: { rank: number; places: number[] }[];
  access: AccessFacts;
  notes: string[];
}

export function previewFacts(data: ContentData, focus = "DEN", window = 3): PreviewFacts | null {
  const round = nextRound(data);
  if (!round) return null;
  const n = names(data);
  const me = data.associations.find((a) => a.code === focus)!;
  const ranked = [...data.associations].sort((a, b) => a.rank - b.rank);
  const nbrs = ranked.filter((a) => a.code !== focus && Math.abs(a.rank - me.rank) <= window);
  const nbrCodes = new Set(nbrs.map((a) => a.code));
  const comps = [...new Set(round.matches.map((m) => m.competition))];
  const finalLeagueRound = comps.filter((c) => data.leaguePhase.filter((m) => m.competition === c && m.homeGoals == null).every((m) => round.matches.includes(m)));
  const tables = Object.fromEntries(comps.map((c) => [c, leagueTable(data.leaguePhase, c)])) as Record<Comp, ReturnType<typeof leagueTable>>;

  const isFocus = (id: string) => n.assocOf(id) === focus;
  const clubMatches = round.matches.filter((m) => isFocus(m.home) || isFocus(m.away)).map((m) => {
    const home = isFocus(m.home), id = home ? m.home : m.away, opp = home ? m.away : m.home;
    const t = tables[m.competition], row = t.find((r) => r.id === id)!;
    const remAfter = row.remaining - 1;
    const outcomes = (["W", "D", "L"] as const).map((res) => {
      const add = res === "W" ? 3 : res === "D" ? 1 : 0;
      const pr = positionRange(t, id, add, remAfter);
      const final = finalLeagueRound.includes(m.competition);
      // Placeringsbonus (inkl. 1/8-finalebonus ved top 8) i landepoint, kun når ligafasen afsluttes i runden
      const ko = m.competition === "UCL" ? 1.5 : m.competition === "UEL" ? 1 : 0.5;
      const bonus = (p: number) => final ? r3((positionBonus(m.competition, p) + (p <= 8 ? ko : 0)) / n.teams(focus)) : 0;
      return { result: res, countryPoints: r3((res === "W" ? 2 : res === "D" ? 1 : 0) / n.teams(focus)),
        positionBest: pr.best, positionWorst: pr.worst, zone: describeZone(m.competition, pr.best, pr.worst, final).zone,
        bonusCountryPointsMin: bonus(pr.worst), bonusCountryPointsMax: bonus(pr.best) };
    });
    return { id, club: n.club(id), opponent: n.club(opp), opponentCountry: n.country(n.assocOf(opp)), home, competition: m.competition,
      date: m.date!, time: m.time, tablePosition: row.position, tablePoints: row.pts, outcomes };
  });

  // Hvem skal vi holde med: kampe med klubber fra nabolande på ranglisten
  const rivalMatches: PreviewFacts["rivalMatches"] = [];
  for (const m of round.matches) {
    if (isFocus(m.home) || isFocus(m.away)) continue;
    const ha = n.assocOf(m.home), aa = n.assocOf(m.away);
    const hR = nbrCodes.has(ha), aR = nbrCodes.has(aa);
    if (!hR && !aR) continue;
    let cheerFor: "home" | "away" | "draw", reason: string;
    if (hR && aR) {
      // To konkurrenter mod hinanden: hold med den, der ligger længst fra os (mindst trussel)
      const dh = Math.abs(data.associations.find((a) => a.code === ha)!.rank - me.rank);
      const da = Math.abs(data.associations.find((a) => a.code === aa)!.rank - me.rank);
      cheerFor = dh === da ? "draw" : dh > da ? "home" : "away";
      reason = "both-rivals";
    } else {
      cheerFor = hR ? "away" : "home";
      reason = hR ? `rival:${ha}` : `rival:${aa}`;
    }
    rivalMatches.push({ matchId: m.id, competition: m.competition, date: m.date!, time: m.time, home: n.club(m.home), homeCountry: n.country(ha),
      away: n.club(m.away), awayCountry: n.country(aa), cheerFor, reason });
  }

  // Scenarier for runden. Øvrige kampe sættes uafgjort (neutralt).
  const pickFor = (m: LeagueMatch, focusRes: "W" | "L", rivalRes: "W" | "L" | "X"): Pick => {
    if (isFocus(m.home)) return focusRes === "W" ? "1" : "2";
    if (isFocus(m.away)) return focusRes === "W" ? "2" : "1";
    const hR = nbrCodes.has(n.assocOf(m.home)), aR = nbrCodes.has(n.assocOf(m.away));
    if (rivalRes === "X" || (hR && aR) || (!hR && !aR)) return "X";
    const rivalHome = hR;
    return (rivalRes === "W") === rivalHome ? "1" : "2";
  };
  // Afgør også senere kampe i samme turnering? Nej: kun rundens kampe; resten forbliver åbne.
  const run = (name: PreviewFacts["scenarios"][number]["name"], fr: "W" | "L", rr: "W" | "L" | "X") => {
    const picks = Object.fromEntries(round.matches.map((m) => [m.id, pickFor(m, fr, rr)])) as Record<string, Pick>;
    const sim = simulate(data, picks);
    const a = sim.associations.find((x) => x.code === focus)!;
    const before = new Map(data.associations.map((x) => [x.code, x.rank]));
    const passed = sim.associations.filter((x) => x.code !== focus && before.get(x.code)! < me.rank && x.rank > a.rank).map((x) => x.name);
    const passedBy = sim.associations.filter((x) => x.code !== focus && before.get(x.code)! > me.rank && x.rank < a.rank).map((x) => x.name);
    return { name, rank: a.rank, total: a.total, season: a.season, places2028: a.places2028, passed, passedBy };
  };
  const scenarios = [run("best", "W", "L"), run("allWin", "W", "X"), run("worst", "L", "W")];

  const pots = potential(data);
  const pot = pots.find((p) => p.code === focus)!;
  const clubsIn = (code: string) => round.matches.reduce((t, m) => t + (n.assocOf(m.home) === code ? 1 : 0) + (n.assocOf(m.away) === code ? 1 : 0), 0);
  const cur = Object.keys(me.seasons).sort().at(-1)!;
  return {
    type: "round-preview", focus, focusName: me.name, season: data.season, generatedAt: new Date().toISOString(), dataAsOf: data.asOf,
    round: { from: round.from, to: round.to, matchCount: round.matches.length, competitions: comps, finalLeagueRound },
    country: { rank: me.rank, total: me.total, season: me.seasons[cur], places2028: me.places2028 ?? placesFor(me.rank, focus), teamsTotal: me.teamsTotal,
      activeTeams: me.teamsActive, pointsPerWin: r3(2 / (me.teamsTotal || 1)), pointsPerDraw: r3(1 / (me.teamsTotal || 1)) },
    neighbours: nbrs.map((a) => {
      const pa = pots.find((p) => p.code === a.code)!;
      const clubsLater = (["UCL", "UEL", "UECL"] as Comp[]).flatMap((c) => leagueTable(data.leaguePhase, c)
        .filter((r) => n.assocOf(r.id) === a.code)
        .map((r) => ({ club: n.club(r.id), competition: c, tablePosition: r.position, tablePoints: r.pts,
          matchesLeftAfterRound: r.remaining - round.matches.filter((m) => m.home === r.id || m.away === r.id).length })))
        .filter((x) => x.matchesLeftAfterRound > 0);
      return { code: a.code, name: a.name, rank: a.rank, total: a.total, gap: r3(a.total - me.total), teamsTotal: a.teamsTotal, clubsInRound: clubsIn(a.code),
        clubsLater, potentialMaxTotal: pa.maxTotal, potentialMinTotal: pa.minTotal, pointsPerWin: r3(2 / (a.teamsTotal || 1)) };
    }),
    clubMatches, rivalMatches, scenarios,
    potential: { maxTotal: pot.maxTotal, minTotal: pot.minTotal, bestRank: pot.bestRank, worstRank: pot.worstRank },
    access: accessFacts(me.rank, focus),
    placesByRank: [...new Set(ranked.filter((a) => Math.abs(a.rank - me.rank) <= window).map((a) => a.rank))].map((rank) => ({ rank, places: placesFor(rank, focus) })),
    notes: [
      "Rangliste-placeringen efter hele sæsonen 2026/27 afgør antallet af europæiske pladser i 2028/29; placeringen undervejs er et øjebliksbillede.",
      "Landepoint = klubbernes samlede point delt med antal klubber landet havde med i Europa (teamsTotal).",
      "Ligafase: sejr 2 point, uafgjort 1 point. Placeringsbonus og 1/8-finalebonus lægges til, når ligafasen er færdigspillet.",
      "access: hvor landets klubber starter i Europa (2028/29) ved den nuværende placering og ved naboplaceringerne, efter UEFA's nuværende adgangsliste. Brug det til at forklare, hvad en placering betyder for ligaens hold (mester, nr. 2, pokalvinder osv.).",
      "Placeringsintervaller i ligafasen er beregnet ud fra point alene (målforskel ignoreres) og er derfor yderpunkter.",
      "Scenarier dækker kun denne runde. Lande med klubber, der spiller ligafase senere (clubsLater), kan stadig hente kamppoint og placeringsbonus i de kampe; deres bonus er ikke med i scenarierne.",
      "Scenarier: øvrige kampe sat uafgjort; i 'best' taber nabolandenes klubber, i 'worst' vinder de og de danske taber; resultater sat som 1-0/1-1/0-1.",
    ],
  };
}

export { positionBonus };

export interface AccessFacts {
  now: { rank: number; da: { slot: string; start: string }[]; en: { slot: string; start: string }[] };
  ifRank: { rank: number; changesDa: ReturnType<typeof accessChanges>; changesEn: ReturnType<typeof accessChanges> }[];
}
/** Adgang ved nuværende placering + hvad der ændrer sig én og to pladser op og ned. */
export function accessFacts(rank: number, code?: string): AccessFacts {
  const ranks = [rank - 2, rank - 1, rank + 1, rank + 2].filter((r) => r >= 1 && r <= 55);
  return {
    now: { rank, da: accessFor(rank, "da", code), en: accessFor(rank, "en", code) },
    ifRank: ranks.map((r) => ({ rank: r, changesDa: accessChanges(rank, r, "da", code), changesEn: accessChanges(rank, r, "en", code) })),
  };
}
