// Content-motor, trin 2: skriver én artikel ud fra et valgt forslag (pitch).
// 1) faktaark + færdige grafer/faktabokse  2) research (web-søgning i landets medier)
// 3) Claude skriver  4) tal-, link- og bloktjek + logiktjek (faste regler + redaktør-gennemlæsning)  5) gemmes som kladde i data/articles/
// Brug: node scripts/write-article.ts --pitch <id> [--dry] [--no-research]   (kræver ANTHROPIC_API_KEY)
import { readFileSync, existsSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { previewFacts, type ContentData } from "../src/content/facts.ts";
import { countryFacts, assetsFor, slugifyClubId, type History, type Pitch } from "../src/content/angles.ts";
import { checkArticle } from "../src/content/validate.ts";
import { ruleChecks, reviewFeedback, REVIEW_SYSTEM, REVIEW_SCHEMA, type ReviewIssue } from "../src/content/logic.ts";
import { RESEARCH_SYSTEM, WRITER_SYSTEM, ARTICLE_SCHEMA } from "../src/content/prompt.ts";
import { saveArticle, type Article, type Research } from "../src/content/store.ts";

const args = process.argv.slice(2);
const opt = (k: string) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
const pitchId = opt("--pitch");
const dry = args.includes("--dry");
const MODEL = "claude-opus-5-5";
if (!pitchId) throw new Error("Angiv --pitch <id> (se data/pitches/latest.json)");

const data: ContentData = JSON.parse(readFileSync("data/site-data.json", "utf8"));
const history: History = JSON.parse(readFileSync("data/history.json", "utf8"));
const media = JSON.parse(readFileSync("data/media.json", "utf8"));
const pitches: { pitches: Pitch[] } = JSON.parse(readFileSync("data/pitches/latest.json", "utf8"));
const pitch = pitches.pitches.find((p) => p.id === pitchId);
if (!pitch) throw new Error(`Ukendt forslag: ${pitchId}`);
type Lang = "da" | "en";
const LANGS: Lang[] = pitch.lang === "en" ? ["en", "da"] : ["da", "en"]; // altid begge sprog; forslagets sprog først

// 1) Faktaark (sprogneutralt) og blokke/links pr. sprog
const facts = pitch.kind === "round-preview" ? previewFacts(data, pitch.country) : countryFacts(data, history, pitch.country);
if (!facts) throw new Error("Ingen data til forslaget");
function linksFor(lang: Lang) {
  const L = lang === "da" ? { land: "/da/land/", klub: "/da/klub/", sim: "/da/simulator", live: "/da/live", metode: "/da/metode", rank: "/da" }
    : { land: "/country/", klub: "/club/", sim: "/simulator", live: "/live", metode: "/method", rank: "/" };
  const links: { path: string; title: string }[] = [
    { path: L.rank, title: lang === "da" ? "Ranglisten" : "The ranking" },
    { path: L.sim, title: "Simulator" }, { path: L.live, title: "Live" }, { path: L.metode, title: lang === "da" ? "Metode" : "Methodology" },
    ...data.associations.filter((a) => a.code === pitch!.country || facts!.neighbours.some((n) => n.code === a.code))
      .map((a) => ({ path: L.land + a.code.toLowerCase(), title: lang === "da" ? a.name : (a.nameEn ?? a.name) })),
    ...data.clubs.filter((c) => c.association === pitch!.country || facts!.neighbours.some((n) => n.code === c.association))
      .map((c) => ({ path: L.klub + slugifyClubId(c.id), title: lang === "da" ? (c.shortDa ?? c.name) : c.name })),
  ];
  if (facts!.type === "round-preview") {
    const f = facts!;
    for (const c of data.clubs) if (f.clubMatches.some((m) => m.opponent === c.name) || f.rivalMatches.some((m) => m.home === c.name || m.away === c.name))
      links.push({ path: L.klub + slugifyClubId(c.id), title: c.name });
  }
  return links;
}
const perLang = Object.fromEntries(LANGS.map((lang) => {
  const assets = assetsFor(facts, data, history, lang);
  return [lang, { assets, internalLinks: linksFor(lang),
    assetIndex: Object.fromEntries(Object.entries(assets).map(([k, a]) => [k, { kind: a.kind, title: a.title }])) }];
})) as Record<Lang, { assets: ReturnType<typeof assetsFor>; internalLinks: { path: string; title: string }[]; assetIndex: Record<string, unknown> }>;

if (dry) { console.log(JSON.stringify({ pitch, facts, assets: perLang[LANGS[0]].assets, internalLinks: perLang[LANGS[0]].internalLinks, perLang }, null, 2)); process.exit(0); }

const client = new Anthropic();

/** Kald med server-side fallback og håndtering af pause_turn (web-søgning kan pause). */
async function call(params: Record<string, unknown>, messages: Anthropic.Beta.BetaMessageParam[]) {
  let container: string | undefined;
  for (let i = 0; i < 6; i++) {
    const res = await client.beta.messages.create({
      model: MODEL, max_tokens: 16000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      ...params, messages, ...(container ? { container } : {}),
    } as Anthropic.Beta.MessageCreateParamsNonStreaming);
    const c = (res as { container?: { id: string } | null }).container;
    if (c?.id) container = c.id;
    if (res.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: res.content }); continue; }
    if (res.stop_reason === "refusal") throw new Error("Claude afviste opgaven");
    if (res.stop_reason === "max_tokens") throw new Error("Svaret blev afkortet (max_tokens)");
    return res.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
  }
  throw new Error("Opgaven blev ved med at pause");
}
const lastJson = (text: string) => { const s = text.indexOf("{"), e = text.lastIndexOf("}"); return JSON.parse(text.slice(s, e + 1)); };

// 2) Research
const outlets: { domain: string }[] = [...(media[pitch.country] ?? []), ...(pitch.country === "DEN" ? [] : media._international ?? [])];
let research: Research = { similarArticles: [], journalists: [], keywords: [], externalLinks: [], outreach: [], summary: "Research sprunget over." };
if (!args.includes("--no-research")) {
  const text = await call({
    system: RESEARCH_SYSTEM, output_config: { effort: "medium" },
    tools: [{ type: "web_search_20260318", name: "web_search", max_uses: 10 }],
  }, [{ role: "user", content: `Artikelforslag: ${pitch.angle}\nBegrundelse: ${pitch.why}\nLand: ${pitch.countryName} (${pitch.country}). Artiklen udgives på dansk og engelsk; find også engelske søgeord til et internationalt publikum.\nSøg især på disse medier: ${outlets.map((o) => o.domain).join(", ")}, og på uefa.com for officielle kilder.` }]);
  try { research = { ...research, ...lastJson(text) }; } catch { research.summary = "Research gav ikke gyldig JSON: " + text.slice(0, 300); }
}

// Kendte journalister (data/outreach-contacts.json) lægges altid ind i outreach for landet
const contacts: { name: string; outlet: string; profile?: string; beat: string; articles: { url: string }[] }[] =
  existsSync("data/outreach-contacts.json") ? (JSON.parse(readFileSync("data/outreach-contacts.json", "utf8"))[pitch.country] ?? []) : [];
for (const c of contacts) {
  if (!research.journalists.some((j) => j.name === c.name)) research.journalists.unshift({ name: c.name, outlet: c.outlet, articleUrl: c.articles[0]?.url ?? "" });
  research.outreach.unshift({ outlet: c.outlet, contact: c.name + (c.profile ? ` (${c.profile})` : ""), why: `Kendt kontakt: ${c.beat}` });
}

// 3) Skriv  4) Tjek (ét nyt forsøg ved fejl) – pr. sprog
type Draft = { title: string; dek: string; body: string; social: string; keywords: string[]; seoTitle: string; metaDescription: string; slug: string };
const allowedExternal = [...research.externalLinks.map((l) => l.url), ...research.similarArticles.map((a) => a.url), "https://www.uefa.com/nationalassociations/uefarankings/"];
const AUDIENCE: Record<Lang, string> = {
  da: "Skriv den danske version til danske læsere og journalister.",
  en: "Write the English version for an international audience (fans and journalists outside Denmark too). Explain briefly what the coefficient decides; use English search terms; adapt the angle, do not translate word for word.",
};
const date = facts.type === "round-preview" ? facts.round.from : new Date().toISOString().slice(0, 10);
const written: Article[] = [];
for (const lang of LANGS) {
  const { assets, internalLinks, assetIndex } = perLang[lang];
  const brief = `${AUDIENCE[lang]}\n\nArtikelforslag: ${pitch.angle}\nBegrundelse: ${pitch.why}\n\nFaktaark (JSON):\n${JSON.stringify(facts)}\n\nassets (brug {{asset:NØGLE}}):\n${JSON.stringify(assetIndex)}\n\ninternalLinks:\n${JSON.stringify(internalLinks)}\n\nResearch:\n${JSON.stringify(research)}`;
  const write = async (feedback?: string): Promise<Draft> => {
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: brief }];
    if (feedback) messages.push({ role: "user", content: feedback });
    const text = await call({
      system: [{ type: "text", text: WRITER_SYSTEM[lang], cache_control: { type: "ephemeral" } }],
      output_config: { effort: "high", format: { type: "json_schema", schema: ARTICLE_SCHEMA } },
    }, messages);
    return JSON.parse(text);
  };
  const verify = (d: Draft) => checkArticle(d, { facts, assets, lang, internal: internalLinks.map((l) => l.path), external: allowedExternal });
  const clubsByCountry = Object.fromEntries((facts.neighbours ?? []).map((n) => [n.code,
    data.clubs.filter((c) => c.association === n.code).flatMap((c) => [c.name, c.shortDa ?? c.name])]));
  /** Logiktjek: faste regler + Claude som skeptisk redaktør (fanger selvfølgeligheder og selvmodsigelser). */
  const logic = async (d: Draft): Promise<ReviewIssue[]> => {
    const text = [d.title, d.dek, d.body, d.social].join("\n\n");
    const rules = ruleChecks(text, facts as never, lang, clubsByCountry);
    const out = await call({ system: REVIEW_SYSTEM, output_config: { effort: "high", format: { type: "json_schema", schema: REVIEW_SCHEMA } } },
      [{ role: "user", content: `Sprog: ${lang}\n\nFaktaark (JSON):\n${JSON.stringify(facts)}\n\nArtikel:\n# ${d.title}\n${d.dek}\n\n${d.body}\n\nOpslag: ${d.social}` }]);
    const reviewed = (JSON.parse(out).issues as Omit<ReviewIssue, "source">[]).map((i) => ({ ...i, source: "review" as const }));
    return [...rules, ...reviewed];
  };
  let draft = await write();
  let check: ReturnType<typeof verify> & { review?: ReviewIssue[] } = verify(draft);
  let issues = await logic(draft);
  for (let attempt = 0; attempt < 2 && (!check.ok || issues.some((i) => i.severity === "error")); attempt++) {
    const fb = [...check.problems.map((p) => "- " + p), reviewFeedback(issues.filter((i) => i.severity === "error"))].filter(Boolean).join("\n");
    draft = await write(`Rettelser nødvendige. Skriv hele artiklen igen, og ret disse fejl:\n${fb}`);
    check = verify(draft);
    issues = await logic(draft);
  }
  const logicErrors = issues.filter((i) => i.severity === "error");
  check = { ...check, ok: check.ok && logicErrors.length === 0, problems: [...check.problems, ...logicErrors.map((i) => `Logik (${i.type}): "${i.quote}" – ${i.explanation}`)], review: issues };
  const slug = `${date}-${draft.slug.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 60)}`;
  written.push({
    slug, lang, type: pitch.kind, focus: pitch.country, status: "draft", pitchId: pitch.id, translationKey: pitch.id,
    createdAt: new Date().toISOString(), roundFrom: facts.type === "round-preview" ? facts.round.from : date, roundTo: facts.type === "round-preview" ? facts.round.to : date,
    title: draft.title, dek: draft.dek, body: draft.body, social: draft.social, keywords: draft.keywords,
    seoTitle: draft.seoTitle, metaDescription: draft.metaDescription,
    author: "Coefficient Index", model: MODEL, assets, research, check, facts,
  });
}
// 5) Gem kladder med krydshenvisning mellem sprogversionerne
const translations = Object.fromEntries(written.map((a) => [a.lang, a.slug]));
for (const a of written) { a.translations = translations; saveArticle(a); }
for (const a of written) console.log(`Gemt kladde: data/articles/${a.slug}.json  (${a.lang}, tjek: ${a.check.ok ? "OK" : a.check.problems!.length + " problemer"})`);
