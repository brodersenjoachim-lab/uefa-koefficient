// Content-motor, trin 2: skriver én artikel ud fra et valgt forslag (pitch).
// 1) faktaark + færdige grafer/faktabokse  2) research (web-søgning i landets medier)
// 3) Claude skriver  4) tal-, link- og bloktjek  5) gemmes som kladde i data/articles/
// Brug: node scripts/write-article.ts --pitch <id> [--dry] [--no-research]   (kræver ANTHROPIC_API_KEY)
import { readFileSync, existsSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { previewFacts, type ContentData } from "../src/content/facts.ts";
import { countryFacts, assetsFor, slugifyClubId, type History, type Pitch } from "../src/content/angles.ts";
import { checkArticle } from "../src/content/validate.ts";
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
const lang = pitch.lang;

// 1) Faktaark og blokke
const facts = pitch.kind === "round-preview" ? previewFacts(data, pitch.country) : countryFacts(data, history, pitch.country);
if (!facts) throw new Error("Ingen data til forslaget");
const assets = assetsFor(facts, data, history, lang);
const L = lang === "da" ? { land: "/da/land/", klub: "/da/klub/", sim: "/da/simulator", live: "/da/live", metode: "/da/metode", rank: "/da" }
  : { land: "/country/", klub: "/club/", sim: "/simulator", live: "/live", metode: "/method", rank: "/" };
const internalLinks: { path: string; title: string }[] = [
  { path: L.rank, title: lang === "da" ? "Ranglisten" : "The ranking" },
  { path: L.sim, title: "Simulator" }, { path: L.live, title: "Live" }, { path: L.metode, title: lang === "da" ? "Metode" : "Methodology" },
  ...data.associations.filter((a) => a.code === pitch.country || facts.neighbours.some((n) => n.code === a.code))
    .map((a) => ({ path: L.land + a.code.toLowerCase(), title: lang === "da" ? a.name : (a.nameEn ?? a.name) })),
  ...data.clubs.filter((c) => c.association === pitch.country || facts.neighbours.some((n) => n.code === c.association))
    .map((c) => ({ path: L.klub + slugifyClubId(c.id), title: c.shortDa ?? c.name })),
];
if (facts.type === "round-preview") {
  // modstandere og "hold med"-klubber får også links
  for (const c of data.clubs) if (facts.clubMatches.some((m) => m.opponent === c.name) || facts.rivalMatches.some((m) => m.home === c.name || m.away === c.name))
    internalLinks.push({ path: L.klub + slugifyClubId(c.id), title: c.name });
}
const assetIndex = Object.fromEntries(Object.entries(assets).map(([k, a]) => [k, { kind: a.kind, title: a.title }]));

if (dry) { console.log(JSON.stringify({ pitch, facts, assets, internalLinks }, null, 2)); process.exit(0); }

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
  }, [{ role: "user", content: `Artikelforslag: ${pitch.angle}\nBegrundelse: ${pitch.why}\nLand: ${pitch.countryName} (${pitch.country}). Sprog for artiklen: ${lang}.\nSøg især på disse medier: ${outlets.map((o) => o.domain).join(", ")}, og på uefa.com for officielle kilder.` }]);
  try { research = { ...research, ...lastJson(text) }; } catch { research.summary = "Research gav ikke gyldig JSON: " + text.slice(0, 300); }
}

// 3) Skriv  4) Tjek (ét nyt forsøg ved fejl)
type Draft = { title: string; dek: string; body: string; social: string; keywords: string[]; seoTitle: string; metaDescription: string; slug: string };
const allowedExternal = [...research.externalLinks.map((l) => l.url), ...research.similarArticles.map((a) => a.url), "https://www.uefa.com/nationalassociations/uefarankings/"];
const brief = `Artikelforslag: ${pitch.angle}\nBegrundelse: ${pitch.why}\n\nFaktaark (JSON):\n${JSON.stringify(facts)}\n\nassets (brug {{asset:NØGLE}}):\n${JSON.stringify(assetIndex)}\n\ninternalLinks:\n${JSON.stringify(internalLinks)}\n\nResearch:\n${JSON.stringify(research)}`;
async function write(feedback?: string): Promise<Draft> {
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: brief }];
  if (feedback) messages.push({ role: "user", content: feedback });
  const text = await call({
    system: [{ type: "text", text: WRITER_SYSTEM[lang], cache_control: { type: "ephemeral" } }],
    output_config: { effort: "high", format: { type: "json_schema", schema: ARTICLE_SCHEMA } },
  }, messages);
  return JSON.parse(text);
}
const verify = (d: Draft) => checkArticle(d, { facts, assets, lang, internal: internalLinks.map((l) => l.path), external: allowedExternal });
let draft = await write();
let check = verify(draft);
if (!check.ok) { draft = await write(`Rettelser nødvendige. Skriv hele artiklen igen:\n${check.problems.map((p) => "- " + p).join("\n")}`); check = verify(draft); }

// 5) Gem kladde
const date = facts.type === "round-preview" ? facts.round.from : new Date().toISOString().slice(0, 10);
const slug = `${date}-${draft.slug.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 60)}`;
if (existsSync(`data/articles/${slug}.json`)) console.log(`Overskriver ${slug}`);
const article: Article = {
  slug, lang, type: pitch.kind, focus: pitch.country, status: "draft", pitchId: pitch.id,
  createdAt: new Date().toISOString(), roundFrom: facts.type === "round-preview" ? facts.round.from : date, roundTo: facts.type === "round-preview" ? facts.round.to : date,
  title: draft.title, dek: draft.dek, body: draft.body, social: draft.social, keywords: draft.keywords,
  seoTitle: draft.seoTitle, metaDescription: draft.metaDescription,
  author: "Coefficient Index", model: MODEL, assets, research, check, facts,
};
saveArticle(article);
console.log(`Gemt kladde: data/articles/${slug}.json  (tjek: ${check.ok ? "OK" : check.problems.length + " problemer"})`);
