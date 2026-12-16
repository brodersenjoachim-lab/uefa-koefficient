// Taltjek: hvert tal i en artikel skal kunne findes i faktaarket.
// Fanger tal, som skribenten (Claude) har opfundet eller regnet forkert.

/** Alle tal i et faktaark (rekursivt), også tal inde i tekststrenge (fx datoer). */
export function factNumbers(facts: unknown): Set<number> {
  const out = new Set<number>();
  const walk = (v: unknown) => {
    if (typeof v === "number") { out.add(round(v)); out.add(round(Math.abs(v))); }
    else if (typeof v === "string") for (const n of numbersIn(v, "en")) out.add(n);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(facts);
  return out;
}

const round = (x: number) => Math.round(x * 1000) / 1000;

/** Tal i en tekst. Dansk: komma er decimaltegn ("44,056"); engelsk: punktum. */
export function numbersIn(text: string, lang: "da" | "en"): number[] {
  const re = lang === "da" ? /\d+(?:,\d+)?/g : /\d+(?:\.\d+)?/g;
  return [...text.matchAll(re)].map((m) => round(Number(m[0].replace(",", "."))));
}

export interface CheckResult { ok: boolean; unknown: { value: number; context: string }[] }

/**
 * Tjekker artikeltekst mod faktaark. Tilladt uden for faktaarket: små heltal 0–10
 * (antal, "fire hold"), sæson-/årstal og tal i links/markdown-URL'er.
 */
export function checkNumbers(text: string, facts: unknown, lang: "da" | "en" = "da", extraAllowed: number[] = []): CheckResult {
  const allowed = factNumbers(facts);
  for (const x of extraAllowed) allowed.add(round(x));
  // Afledte tal skribenten må bruge: år og sæsoner
  for (let y = 2020; y <= 2035; y++) { allowed.add(y); allowed.add(y % 100); }
  const clean = text.replace(/\]\([^)]*\)/g, "]").replace(/https?:\/\/\S+/g, "");
  const re = lang === "da" ? /\d+(?:,\d+)?/g : /\d+(?:\.\d+)?/g;
  const unknown: CheckResult["unknown"] = [];
  for (const m of clean.matchAll(re)) {
    const v = round(Number(m[0].replace(",", ".")));
    if (Number.isInteger(v) && v >= 0 && v <= 10) continue;
    if (allowed.has(v)) continue;
    const i = m.index ?? 0;
    unknown.push({ value: v, context: clean.slice(Math.max(0, i - 40), i + 40).replace(/\s+/g, " ") });
  }
  return { ok: unknown.length === 0, unknown };
}
