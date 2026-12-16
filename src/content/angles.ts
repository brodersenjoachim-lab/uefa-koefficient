// Vinkler og forslag: landefakta, runde-opsamling, grafer/faktabokse og en liste af artikelforslag.
// Alle tal kommer fra data; grafer og tabeller bygges her (ikke af skribenten), så de altid er korrekte.
import { accessChanges } from "./access.ts";
import { accessFacts, type AccessFacts } from "./facts.ts";
import { potential, placesFor, truncate3, type Comp } from "../scenario.ts";
import { previewFacts, nextRound, type ContentData, type PreviewFacts } from "./facts.ts";

export interface History { seasons: Record<string, { type: string; associations: { code: string; rank: number; total: number }[] }> }

const r3 = (x: number) => Math.round(x * 1000) / 1000;
const ZONES = [5, 6, 12, 15, 33, 50]; // sidste placering før antallet af pladser ændres

// ---------- Visuelle blokke (renderes af sitet) ----------
export type Asset =
  | { kind: "factbox"; title: string; items: { label: string; value: string }[] }
  | { kind: "chart"; chart: "bar" | "line"; title: string; subtitle?: string; unit: string; highlight?: string; invertY?: boolean;
      asOf?: string; series: { name: string; data: DataPoint[] }[] }
  | { kind: "table"; title: string; columns: string[]; rows: (string | number)[][]; icons?: (RowIcon | null)[] };
/** Datapunkt: x er etiketten; flag = flag-icons-kode (fx "dk"), logo = klublogo-URL, highlight = fokus. */
export interface DataPoint { x: string; y: number; flag?: string; logo?: string; highlight?: boolean }
/** Ikoner for en tabelrække: flag og/eller logo for første kolonne, evt. hjemme-/udehold. */
export interface RowIcon { flag?: string; logo?: string; homeLogo?: string; awayLogo?: string }

const fmt = (x: number, lang: "da" | "en" = "da") => lang === "da" ? x.toFixed(3).replace(".", ",") : x.toFixed(3);
const placesText = (p: number[], lang: "da" | "en") => lang === "da"
  ? `CL ${p[0]} · EL ${p[1]} · ECL ${p[2]}` : `CL ${p[0]} · EL ${p[1]} · ECL ${p[2]}`;

// ---------- Landefakta (bruges til status-, milepæls- og potentialeartikler) ----------
export interface CountryFacts {
  type: "country-status"; focus: string; focusName: string; focusNameEn: string; season: string; dataAsOf?: string;
  country: { rank: number; rankBeforeRound: number | null; previousSeasonRank: number | null; total: number; season: number;
    places2028: number[]; teamsTotal: number; activeTeams: number };
  access: AccessFacts;
  neighbours: { code: string; name: string; rank: number; total: number; gap: number }[];
  potential: { maxTotal: number; minTotal: number; bestRank: number; worstRank: number; remainingMatches: number };
  history: { season: string; rank: number; total: number }[];
  bestRankInHistory: number | null; historySeasons: number;
  zoneAbove: { rank: number; places: number[] } | null; zoneBelow: { rank: number; places: number[] } | null;
  clubs: { name: string; competition: Comp; points: number; active: boolean; seasonRank?: number; link: string }[];
  lastRound: { from: string; to: string } | null;
  nextRound: { from: string; to: string } | null;
}

export function countryFacts(data: ContentData, history: History, code: string, window = 3): CountryFacts {
  const a = data.associations.find((x) => x.code === code)!;
  const ranked = [...data.associations].sort((x, y) => x.rank - y.rank);
  const pot = potential(data).find((p) => p.code === code)!;
  const hist = Object.entries(history.seasons).filter(([, v]) => v.type === "final")
    .map(([season, v]) => { const r = v.associations.find((x) => x.code === code); return r ? { season, rank: r.rank, total: r.total } : null; })
    .filter((x): x is { season: string; rank: number; total: number } => !!x);
  const cur = Object.keys(a.seasons).sort().at(-1)!;
  const myPlaces = placesFor(a.rank, code);
  // Nærmeste placering over/under, hvor antallet af pladser ændrer sig
  const up = ZONES.filter((z) => z < a.rank).at(-1);
  const down = ZONES.find((z) => z >= a.rank);
  const nr = nextRound(data);
  return {
    type: "country-status", focus: code, focusName: a.name, focusNameEn: a.nameEn ?? a.name, season: data.season, dataAsOf: data.asOf,
    country: { rank: a.rank, rankBeforeRound: a.rankBeforeRound ?? null, previousSeasonRank: hist.at(-1)?.rank ?? null, total: a.total,
      season: a.seasons[cur], places2028: a.places2028 ?? myPlaces, teamsTotal: a.teamsTotal, activeTeams: a.teamsActive },
    access: accessFacts(a.rank, code),
    neighbours: ranked.filter((x) => x.code !== code && Math.abs(x.rank - a.rank) <= window)
      .map((x) => ({ code: x.code, name: x.name, rank: x.rank, total: x.total, gap: r3(x.total - a.total) })),
    potential: { maxTotal: pot.maxTotal, minTotal: pot.minTotal, bestRank: pot.bestRank, worstRank: pot.worstRank, remainingMatches: pot.remainingMatches },
    history: hist, bestRankInHistory: hist.length ? Math.min(...hist.map((h) => h.rank)) : null, historySeasons: hist.length,
    zoneAbove: up ? { rank: up, places: placesFor(up, code) } : null,
    zoneBelow: down != null && down + 1 <= 55 ? { rank: down + 1, places: placesFor(down + 1, code) } : null,
    clubs: data.clubs.filter((c) => c.association === code).sort((x, y) => y.points - x.points)
      .map((c) => ({ name: c.association === "DEN" ? (c.shortDa ?? c.name) : c.name, competition: c.competition, points: c.points,
        active: c.active, seasonRank: c.seasonRank, link: `/da/klub/${slugifyClubId(c.id)}` })),
    lastRound: data.lastRound ? { from: data.lastRound.from, to: data.lastRound.to } : null,
    nextRound: nr ? { from: nr.from, to: nr.to } : null,
  };
}

/** Samme slug-regel som sitet (src/lib/data.ts slugifyClubId). */
export function slugifyClubId(id: string): string {
  const L: Record<string, string> = { ø: "o", æ: "ae", œ: "oe", ł: "l", đ: "d", ð: "d", þ: "th", ß: "ss", ı: "i" };
  return id.toLowerCase().replace(/[øæœłđðþßı]/g, (x) => L[x] ?? x).normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

// ---------- Blokke til artikler ----------
export function assetsFor(facts: PreviewFacts | CountryFacts, data: ContentData, history: History, lang: "da" | "en" = "da"): Record<string, Asset> {
  const code = facts.focus;
  const cf = facts.type === "country-status" ? facts : countryFacts(data, history, code);
  const name = lang === "da" ? cf.focusName : cf.focusNameEn;
  const da = lang === "da";
  const out: Record<string, Asset> = {};
  // Engelske navne: lande (dansk -> engelsk) og danske klubber (dansk kortnavn -> fuldt navn)
  const EN = new Map<string, string>();
  for (const x of data.associations) if (x.nameEn) EN.set(x.name, x.nameEn);
  for (const c of data.clubs) if (c.shortDa && c.shortDa !== c.name) EN.set(c.shortDa, c.name);
  const flagOf = new Map<string, string>(data.associations.map((x) => [x.code, (x as { flag?: string }).flag ?? x.code.toLowerCase()]));
  const logos = (data as { logos?: Record<string, string> }).logos ?? {};
  const logoOf = (id: string) => data.clubs.find((c) => c.id === id)?.logo ?? logos[id] ?? undefined;
  const idByName = (n: string) => data.clubs.find((c) => c.name === n || c.shortDa === n)?.id;
  const asOf = data.asOf;
  const tr = (t: string) => { if (da) return t; let r = t; for (const [k, v] of EN) r = r.split(k).join(v); return r; };
  const above = cf.neighbours.filter((n) => n.rank < cf.country.rank).at(-1);
  const below = cf.neighbours.find((n) => n.rank > cf.country.rank);
  out.status = { kind: "factbox", title: da ? `${name} lige nu` : `${name} right now`, items: [
    { label: da ? "Placering" : "Rank", value: `${da ? "nr." : "No."} ${cf.country.rank}` },
    { label: da ? "Point (5 år)" : "Points (5 years)", value: fmt(cf.country.total, lang) },
    { label: da ? "Point denne sæson" : "Points this season", value: fmt(cf.country.season, lang) },
    ...(above ? [{ label: da ? `Op til nr. ${above.rank} (${above.name})` : `To No. ${above.rank} (${tr(above.name)})`, value: fmt(above.gap, lang) }] : []),
    ...(below ? [{ label: da ? `Foran nr. ${below.rank} (${below.name})` : `Ahead of No. ${below.rank} (${tr(below.name)})`, value: fmt(-below.gap, lang) }] : []),
    { label: da ? "Pladser i 2028/29" : "Places in 2028/29", value: placesText(cf.country.places2028, lang) },
  ] };
  out.neighbours = { kind: "chart", chart: "bar", title: da ? "Ranglisten omkring " + name : "The ranking around " + name, unit: da ? "point" : "points",
    subtitle: da ? "UEFA's 5-årskoefficient" : "UEFA 5-year coefficient", asOf,
    highlight: tr(cf.focusName), series: [{ name: da ? "Point (5 år)" : "Points (5 years)",
      data: [...cf.neighbours, { code, name: cf.focusName, rank: cf.country.rank, total: cf.country.total, gap: 0 }]
        .sort((x, y) => x.rank - y.rank).map((n) => ({ x: `${n.rank}. ${tr(n.name)}`, y: n.total, flag: flagOf.get(n.code), highlight: n.code === code })) }] };
  if (cf.history.length) out.history = { kind: "chart", chart: "line", invertY: true, title: da ? `${name}s placering sæson for sæson` : `${name}'s rank season by season`,
    subtitle: da ? "Slutplacering pr. sæson (* = lige nu)" : "Final rank per season (* = now)", asOf,
    unit: da ? "placering" : "rank", series: [{ name, data: [...cf.history.map((h) => ({ x: h.season, y: h.rank, flag: flagOf.get(code) })), { x: `${cf.season}*`, y: cf.country.rank, flag: flagOf.get(code), highlight: true }] }] };
  out.potential = { kind: "factbox", title: da ? "Så langt kan det gå i resten af sæsonen" : "How far it can go this season", items: [
    { label: da ? "Teoretisk bedste placering" : "Best possible rank", value: `${da ? "nr." : "No."} ${cf.potential.bestRank}` },
    { label: da ? "Teoretisk værste placering" : "Worst possible rank", value: `${da ? "nr." : "No."} ${cf.potential.worstRank}` },
    { label: da ? "Maks. point" : "Max points", value: fmt(cf.potential.maxTotal, lang) },
    { label: da ? "Min. point (sikret)" : "Min points (secured)", value: fmt(cf.potential.minTotal, lang) },
  ] };
  const clubRows = data.clubs.filter((c) => c.association === code).sort((x, y) => y.points - x.points);
  if (clubRows.length) out.clubPoints = { kind: "chart", chart: "bar", title: da ? `Point pr. klub: ${name}` : `Points per club: ${name}`,
    subtitle: da ? "Klubbernes point i denne sæson" : "Club points this season", unit: da ? "point" : "points", asOf, highlight: tr(cf.focusName),
    series: [{ name: da ? "Point" : "Points", data: clubRows.map((c) => ({ x: tr(c.association === "DEN" ? (c.shortDa ?? c.name) : c.name), y: c.points, logo: c.logo ?? undefined, highlight: c.active })) }] };
  out.clubs = { kind: "table", icons: clubRows.map((c) => ({ logo: c.logo ?? undefined, flag: flagOf.get(c.association) })), title: da ? `${name}s klubber i Europa` : `${name}'s clubs in Europe`,
    columns: da ? ["Klub", "Turnering", "Point", "Status"] : ["Club", "Competition", "Points", "Status"],
    rows: cf.clubs.map((c) => [tr(c.name), c.competition, c.points, c.active ? (da ? "Med" : "In") : (da ? "Ude" : "Out")]) };
  // Hvad én plads op betyder for ligaens hold (Superliga-sprog): kun hvis der er en forskel
  {
    const up = cf.country.rank - 1;
    const ch = up >= 1 ? accessChanges(cf.country.rank, up, lang, code) : [];
    if (ch.length) out.access = { kind: "factbox", title: da ? `Det giver nr. ${up} i stedet for nr. ${cf.country.rank}` : `What No. ${up} gives instead of No. ${cf.country.rank}`,
      items: ch.map((c) => ({ label: c.slot, value: `${c.from} → ${c.to}` })) };
  }
  if (facts.type === "round-preview") {
    out.matches = { kind: "table", title: da ? "Rundens kampe" : "This round's matches",
      icons: facts.clubMatches.map((c) => { const opp = idByName(c.opponent); const own = logoOf(c.id), o = opp ? logoOf(opp) : undefined;
        return { homeLogo: c.home ? own : o, awayLogo: c.home ? o : own }; }),
      columns: da ? ["Kamp", "Tid", "Sejr giver", "Placering ved sejr", "Placering ved nederlag"] : ["Match", "Kick-off", "Win gives", "Position if win", "Position if loss"],
      rows: facts.clubMatches.map((c) => {
        const [w, , l] = c.outcomes;
        const match = c.home ? `${c.club} – ${c.opponent}` : `${c.opponent} – ${c.club}`;
        return [tr(match), `${c.date.slice(8)}/${c.date.slice(5, 7)} ${c.time ?? ""}`.trim(), `${fmt(w.countryPoints, lang)} + ${da ? "bonus" : "bonus"}`,
          `${w.positionBest}-${w.positionWorst}`, `${l.positionBest}-${l.positionWorst}`];
      }) };
    out.scenarioChart = { kind: "chart", chart: "bar", title: da ? `Sådan kan ${name} ende efter runden` : `Where ${name} could stand after the round`,
      subtitle: da ? "Point (5 år) i tre scenarier" : "Points (5 years) in three scenarios", unit: da ? "point" : "points", asOf, highlight: tr(cf.focusName),
      series: [{ name: da ? "Point" : "Points", data: facts.scenarios.map((s) => ({
        x: `${{ best: da ? "Bedste udfald" : "Best case", allWin: da ? "Alle vinder" : "All win", worst: da ? "Værste udfald" : "Worst case" }[s.name]} (${da ? "nr." : "No."} ${s.rank})`,
        y: s.total, flag: flagOf.get(code), highlight: s.name !== "worst" })) }] };
    out.scenarios = { kind: "table", title: da ? "Scenarier for runden" : "Scenarios for the round",
      columns: da ? ["Scenarie", "Placering", "Point", "Pladser 2028/29"] : ["Scenario", "Rank", "Points", "Places 2028/29"],
      rows: facts.scenarios.map((s) => [
        { best: da ? "Bedste udfald" : "Best case", allWin: da ? "Alle danske vinder, resten uafgjort" : "All wins, rest drawn", worst: da ? "Værste udfald" : "Worst case" }[s.name],
        s.rank, fmt(s.total, lang), placesText(s.places2028, lang)]) };
  }
  return out;
}

// ---------- Artikelforslag ----------
export interface Pitch {
  id: string; country: string; countryName: string; kind: "round-preview" | "country-status";
  angle: string; why: string; lang: "da" | "en"; score: number;
}

export function buildPitches(data: ContentData, history: History, today = new Date().toISOString().slice(0, 10)): Pitch[] {
  const pitches: Pitch[] = [];
  const nr = nextRound(data);
  const daysTo = nr ? (Date.parse(nr.from) - Date.parse(today)) / 86400000 : Infinity;
  const tag = nr?.from ?? today;
  const dk = data.associations.find((a) => a.code === "DEN")!;

  // 1. Danmark: optakt til næste runde
  if (nr && daysTo <= 7) {
    const f = previewFacts(data, "DEN");
    if (f && f.clubMatches.length) {
      const best = f.scenarios[0];
      pitches.push({ id: `${tag}-den-optakt`, country: "DEN", countryName: "Danmark", kind: "round-preview", lang: "da", score: 100,
        angle: `Optakt: Det skal Danmark håbe på i runden ${nr.from}`,
        why: `${f.clubMatches.length} danske kampe. Bedste udfald: nr. ${best.rank}${best.passed.length ? ` (forbi ${best.passed.join(", ")})` : ""}.` });
      // Klubvinkel: dansk klub med åben skæbne i sidste ligafaserunde
      for (const c of f.clubMatches) {
        const [w, , l] = c.outcomes;
        // Kun klubber, der kan ryge ud med et nederlag (størst dramatik)
        if (f.round.finalLeagueRound.includes(c.competition) && l.positionWorst > 24) {
          pitches.push({ id: `${tag}-${slugifyClubId(c.id)}`, country: "DEN", countryName: "Danmark", kind: "round-preview", lang: "da", score: 70,
            angle: `${c.club} mod ${c.opponent}: alt står på spil i sidste ligafaserunde`,
            why: `Med sejr mellem nr. ${w.positionBest} og ${w.positionWorst}, med nederlag mellem nr. ${l.positionBest} og ${l.positionWorst}.` });
        }
      }
    }
  }
  // 2. Danmark: hvor langt kan vi nå (potentiale)
  const dkf = countryFacts(data, history, "DEN");
  pitches.push({ id: `${tag}-den-potentiale`, country: "DEN", countryName: "Danmark", kind: "country-status", lang: "da", score: 60,
    angle: "Så højt kan Danmark nå i denne sæson, og hvad det betyder for de danske Europa-pladser",
    why: `Teoretisk spænd nr. ${dkf.potential.bestRank}-${dkf.potential.worstRank}. Nu nr. ${dk.rank} (${placesText(dkf.country.places2028, "da")}).` });

  // 3. Andre lande: spring, milepæle, bedste placering i datasættet, tærskler for flere pladser
  for (const a of data.associations) {
    if (a.code === "DEN") continue;
    const cf = countryFacts(data, history, a.code);
    const moved = (a.rankBeforeRound ?? a.rank) - a.rank;
    const reasons: string[] = []; let score = 0;
    if (moved >= 2) { reasons.push(`rykkede ${moved} pladser op i seneste runde`); score += 10 * moved; }
    if (cf.bestRankInHistory != null && a.rank < cf.bestRankInHistory && cf.historySeasons >= 3) {
      reasons.push(`bedre end nogen slutplacering de seneste ${cf.historySeasons} sæsoner (bedste var nr. ${cf.bestRankInHistory})`); score += 25;
    }
    for (const m of [5, 10, 15]) if (a.rank > m && cf.potential.bestRank <= m && a.rank - m <= 3) {
      reasons.push(`kan stadig nå top ${m}`); score += 15; break;
    }
    if (cf.zoneAbove && a.rank - cf.zoneAbove.rank <= 2 && cf.potential.bestRank <= cf.zoneAbove.rank) {
      const gain = cf.zoneAbove.places.map((p, i) => p - cf.country.places2028[i]);
      if (gain.some((g) => g)) { reasons.push(`${a.rank - cf.zoneAbove.rank} placering(er) fra flere/bedre Europa-pladser`); score += 10; }
    }
    if (!reasons.length) continue;
    pitches.push({ id: `${tag}-${a.code.toLowerCase()}-status`, country: a.code, countryName: a.name, kind: "country-status", lang: "en", score,
      angle: `${a.name}: ${reasons[0]}`, why: `Nr. ${a.rank} med ${fmt(a.total)} point; ${reasons.join("; ")}.` });
  }
  return pitches.sort((x, y) => y.score - x.score).slice(0, 10);
}

export { truncate3 };
