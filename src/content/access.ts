// Adgangsliste: hvor et lands klubber starter i Europa ud fra landets placering på ranglisten.
// Samme regler som scripts/build-site-data.py entry() og Lovable src/lib/access-list.ts (UEFA's nuværende standardliste).
// Bruges til at forklare placeringer i "Superliga-sprog": hvilken runde mester, nr. 2, pokalvinder osv. starter i.

export type Slot = "champion" | "second" | "third" | "fourth" | "fifth" | "sixth" | "cup";
export type Entry = Partial<Record<Slot, [comp: "UCL" | "UEL" | "UECL", round: "LP" | "PO" | "Q3" | "Q2" | "Q1"]>>;

type Rule = [lo: number, hi: number, comp: "UCL" | "UEL" | "UECL", round: "LP" | "PO" | "Q3" | "Q2" | "Q1"];
const RULES: Record<Slot, Rule[]> = {
  champion: [[1, 10, "UCL", "LP"], [11, 14, "UCL", "PO"], [15, 23, "UCL", "Q2"], [24, 55, "UCL", "Q1"]],
  second: [[1, 6, "UCL", "LP"], [7, 9, "UCL", "Q3"], [10, 15, "UCL", "Q2"], [16, 33, "UECL", "Q2"], [34, 55, "UECL", "Q1"]],
  third: [[1, 5, "UCL", "LP"], [6, 6, "UCL", "Q3"], [7, 12, "UEL", "Q2"], [13, 29, "UECL", "Q2"], [30, 50, "UECL", "Q1"]],
  fourth: [[1, 4, "UCL", "LP"], [5, 5, "UCL", "Q3"], [6, 6, "UEL", "Q2"], [7, 15, "UECL", "Q2"]],
  fifth: [[1, 5, "UEL", "LP"], [6, 6, "UECL", "Q2"]],
  sixth: [[1, 5, "UECL", "PO"]],
  cup: [[1, 7, "UEL", "LP"], [8, 12, "UEL", "PO"], [13, 15, "UEL", "Q3"], [16, 20, "UEL", "Q2"], [21, 33, "UEL", "Q1"], [34, 44, "UECL", "Q2"], [45, 55, "UECL", "Q1"]],
};
const ORDER: Slot[] = ["champion", "second", "third", "fourth", "fifth", "sixth", "cup"];

export function entry(rank: number): Entry {
  const e: Entry = {};
  for (const s of ORDER) { const r = RULES[s].find(([lo, hi]) => lo <= rank && rank <= hi); if (r) e[s] = [r[2], r[3]]; }
  return e;
}

const SLOT: Record<"da" | "en", Record<Slot, string>> = {
  da: { champion: "Mesteren", second: "Nr. 2", third: "Nr. 3", fourth: "Nr. 4", fifth: "Nr. 5", sixth: "Nr. 6", cup: "Pokalvinderen" },
  en: { champion: "League champions", second: "Runners-up", third: "Third place", fourth: "Fourth place", fifth: "Fifth place", sixth: "Sixth place", cup: "Cup winners" },
};
// Lande, hvor en plads uddeles anderledes end efter ren ligaplacering
const SLOT_OVERRIDE: Record<string, Partial<Record<"da" | "en", Partial<Record<Slot, string>>>>> = {
  DEN: { da: { fourth: "Vinderen af Superligaens Europa-playoff" }, en: { fourth: "Winner of the Superliga European play-off" } },
};
const slotName = (s: Slot, lang: "da" | "en", code?: string) => (code && SLOT_OVERRIDE[code]?.[lang]?.[s]) || SLOT[lang][s];
const COMP: Record<"da" | "en", Record<string, string>> = {
  da: { UCL: "Champions League", UEL: "Europa League", UECL: "Conference League" },
  en: { UCL: "Champions League", UEL: "Europa League", UECL: "Conference League" },
};
const ROUND: Record<"da" | "en", Record<string, string>> = {
  da: { LP: "ligafasen (direkte)", PO: "playoff-runden", Q3: "3. kvalifikationsrunde", Q2: "2. kvalifikationsrunde", Q1: "1. kvalifikationsrunde" },
  en: { LP: "the league phase (direct)", PO: "the play-off round", Q3: "the third qualifying round", Q2: "the second qualifying round", Q1: "the first qualifying round" },
};
const RANK_ORDER = { LP: 5, PO: 4, Q3: 3, Q2: 2, Q1: 1 } as const;
const COMP_ORDER = { UCL: 3, UEL: 2, UECL: 1 } as const;
const better = (a: [string, string], b: [string, string]) =>
  COMP_ORDER[a[0] as "UCL"] * 10 + RANK_ORDER[a[1] as "LP"] > COMP_ORDER[b[0] as "UCL"] * 10 + RANK_ORDER[b[1] as "LP"];

export const describe = (e: [string, string], lang: "da" | "en") => `${COMP[lang][e[0]]}, ${ROUND[lang][e[1]]}`;

export interface AccessChange { slot: string; from: string; to: string; better: boolean }
/** Forskelle i startrunder mellem to placeringer, i almindeligt sprog. Tom liste = ingen forskel. */
export function accessChanges(fromRank: number, toRank: number, lang: "da" | "en", code?: string): AccessChange[] {
  const a = entry(fromRank), b = entry(toRank), out: AccessChange[] = [];
  for (const s of ORDER) {
    const x = a[s], y = b[s];
    if (!x && !y) continue;
    if (x && y && x[0] === y[0] && x[1] === y[1]) continue;
    out.push({ slot: slotName(s, lang, code), from: x ? describe(x, lang) : (lang === "da" ? "ingen plads" : "no place"),
      to: y ? describe(y, lang) : (lang === "da" ? "ingen plads" : "no place"), better: !!y && (!x || better(y, x)) });
  }
  return out;
}

/** Hele adgangen for en placering, fx til faktaark. */
export function accessFor(rank: number, lang: "da" | "en", code?: string) {
  const e = entry(rank);
  return ORDER.filter((s) => e[s]).map((s) => ({ slot: slotName(s, lang, code), start: describe(e[s]!, lang) }));
}
