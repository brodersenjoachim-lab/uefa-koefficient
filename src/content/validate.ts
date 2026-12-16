// Taltjek: hvert tal i en artikel skal kunne findes i faktaarket.
// Fanger tal, som skribenten (Claude) har opfundet eller regnet forkert.

/** Alle tal i et faktaark (rekursivt), også tal inde i tekststrenge (fx datoer). */
export function factNumbers(facts: unknown): Set<number> {
  const out = new Set<number>();
  const walk = (v: unknown) => {
    if (typeof v === "number") { out.add(round(v)); out.add(round(Math.abs(v))); }
    else if (typeof v === "string") for (const n of [...numbersIn(v, "en"), ...numbersIn(v, "da")]) out.add(n);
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

export interface ArticleCheck { ok: boolean; problems: string[]; unknown: CheckResult["unknown"] }

/**
 * Fuldt tjek af en artikel: tal (mod faktaark + blokke), {{asset:…}}-blokke findes,
 * interne links er kendte sider, eksterne links stammer fra researchen.
 */
export function checkArticle(
  d: { title: string; dek: string; body: string; social: string; seoTitle?: string; metaDescription?: string },
  ctx: { facts: unknown; assets: Record<string, unknown>; lang: "da" | "en"; internal: string[]; external: string[] },
): ArticleCheck {
  const problems: string[] = [];
  const text = [d.title, d.dek, d.body, d.social, d.seoTitle ?? "", d.metaDescription ?? ""].join("\n").replace(/\{\{asset:[^}]*\}\}/g, "");
  const nums = checkNumbers(text, { f: ctx.facts, a: ctx.assets }, ctx.lang);
  for (const u of nums.unknown) problems.push(`Tallet ${u.value} findes ikke i faktaarket ("…${u.context}…")`);
  const used = [...d.body.matchAll(/\{\{asset:([^}]+)\}\}/g)].map((m) => m[1].trim());
  for (const k of used) if (!(k in ctx.assets)) problems.push(`Ukendt blok {{asset:${k}}}`);
  if (used.length < 2) problems.push("Artiklen skal bruge mindst 2 visuelle blokke ({{asset:…}})");
  for (const m of d.body.matchAll(/\]\(([^)\s]+)\)/g)) {
    const url = m[1];
    if (url.startsWith("/")) { if (!ctx.internal.includes(url.replace(/\/$/, "") || "/")) problems.push(`Ukendt internt link ${url}`); }
    else if (!url.startsWith("https://coefficientindex.com") && !ctx.external.some((e) => e.replace(/\/$/, "") === url.replace(/\/$/, ""))) problems.push(`Eksternt link ikke fundet i research: ${url}`);
  }
  if (d.seoTitle && d.seoTitle.length > 65) problems.push("seoTitle er over 60 tegn");
  if (d.metaDescription && (d.metaDescription.length < 110 || d.metaDescription.length > 160)) problems.push("metaDescription skal være 140-155 tegn");
  return { ok: problems.length === 0, problems, unknown: nums.unknown };
}
