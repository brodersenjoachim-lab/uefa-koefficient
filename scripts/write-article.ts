// Content-motor: bygger faktaark, lader Claude skrive artiklen, tjekker tallene og gemmer en kladde.
// Brug: node scripts/write-article.ts [preview] [--focus DEN] [--dry]  (kræver ANTHROPIC_API_KEY, undtagen --dry)
// Output: data/articles/<slug>.json (status "draft") + data/articles/index.json
import { readFileSync, existsSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { previewFacts, type ContentData } from "../src/content/facts.ts";
import { checkNumbers } from "../src/content/validate.ts";
import { SYSTEM_DA, ARTICLE_SCHEMA } from "../src/content/prompt.ts";
import { saveArticle, type Article } from "../src/content/store.ts";

const args = process.argv.slice(2);
const type = args.find((a) => !a.startsWith("--")) ?? "preview";
const focus = args.includes("--focus") ? args[args.indexOf("--focus") + 1] : "DEN";
const dry = args.includes("--dry");
const force = args.includes("--force");
const MODEL = "claude-opus-5-5";

const data: ContentData = JSON.parse(readFileSync("data/site-data.json", "utf8"));
if (type !== "preview") throw new Error(`Ukendt artikeltype: ${type}`);
const facts = previewFacts(data, focus);
if (!facts || !facts.clubMatches.length) { console.log(`Ingen kommende kampe for ${focus} — ingen artikel.`); process.exit(0); }

// Optakt skrives tidligst 3 dage før runden (den daglige kørsel rammer så dagen før/dagen for)
const daysTo = (Date.parse(facts.round.from) - Date.now()) / 86400000;
if (daysTo > 3 && !force) { console.log(`Næste runde (${facts.round.from}) er mere end 3 dage væk — venter.`); process.exit(0); }

const slug = `${facts.round.from}-optakt-${facts.focusName.toLowerCase().replace(/[^a-zæøå0-9]+/g, "-")}`;
if (existsSync(`data/articles/${slug}.json`) && !force) { console.log(`Findes allerede: ${slug} (brug --force)`); process.exit(0); }
if (dry) { console.log(JSON.stringify(facts, null, 2)); process.exit(0); }

const client = new Anthropic();
type Draft = { title: string; dek: string; body: string; social: string; keywords: string[] };

async function write(feedback?: string): Promise<Draft> {
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    { role: "user", content: `Faktaark (JSON):\n${JSON.stringify(facts)}\n\nSkriv en optakt til runden.` },
  ];
  if (feedback) messages.push({ role: "user", content: feedback });
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "high", format: { type: "json_schema", schema: ARTICLE_SCHEMA } },
    system: [{ type: "text", text: SYSTEM_DA, cache_control: { type: "ephemeral" } }],
    messages,
  } as Anthropic.Beta.MessageCreateParamsNonStreaming);
  if (res.stop_reason === "refusal") throw new Error("Claude afviste opgaven");
  if (res.stop_reason === "max_tokens") throw new Error("Svaret blev afkortet (max_tokens)");
  const text = res.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
  return JSON.parse(text) as Draft;
}

const fullText = (d: Draft) => [d.title, d.dek, d.body, d.social].join("\n");
let draft = await write();
let check = checkNumbers(fullText(draft), facts, "da");
if (!check.ok) {
  // Ét nyt forsøg med besked om de tal, der ikke findes i faktaarket
  const list = check.unknown.map((u) => `- ${u.value} ("…${u.context}…")`).join("\n");
  draft = await write(`Disse tal findes ikke i faktaarket og skal fjernes eller erstattes med tal fra arket:\n${list}\nSkriv hele artiklen igen.`);
  check = checkNumbers(fullText(draft), facts, "da");
}

const article: Article = {
  slug, lang: "da", type: "round-preview", focus, status: "draft",
  createdAt: new Date().toISOString(), roundFrom: facts.round.from, roundTo: facts.round.to,
  title: draft.title, dek: draft.dek, body: draft.body, social: draft.social, keywords: draft.keywords,
  author: "Coefficient Index", model: MODEL, check, facts,
};
saveArticle(article);
console.log(`Gemt kladde: data/articles/${slug}.json  (taltjek: ${check.ok ? "OK" : `${check.unknown.length} ukendte tal`})`);
if (!check.ok) process.exitCode = 2;
