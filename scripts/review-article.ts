// Kører logiktjekket (faste regler + Claude som redaktør) på en eksisterende artikel og gemmer resultatet.
// Brug: node scripts/review-article.ts <slug> [--rules-only]   (uden --rules-only kræves ANTHROPIC_API_KEY)
import Anthropic from "@anthropic-ai/sdk";
import { readFileSync } from "node:fs";
import { loadArticle, saveArticle } from "../src/content/store.ts";
import { ruleChecks, REVIEW_SYSTEM, REVIEW_SCHEMA, type ReviewIssue } from "../src/content/logic.ts";

const [slug, flag] = process.argv.slice(2);
if (!slug) throw new Error("Angiv <slug>");
const a = loadArticle(slug);
const data = JSON.parse(readFileSync("data/site-data.json", "utf8"));
const clubsByCountry: Record<string, string[]> = {};
for (const c of data.clubs) (clubsByCountry[c.association] ??= []).push(c.name, c.shortDa ?? c.name);
const text = [a.title, a.dek, a.body, a.social].join("\n\n");
let issues: ReviewIssue[] = ruleChecks(text, a.facts as never, a.lang, clubsByCountry);
if (flag !== "--rules-only") {
  const res = await new Anthropic().beta.messages.create({
    model: "claude-opus-5-5", max_tokens: 16000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    system: REVIEW_SYSTEM, output_config: { effort: "high", format: { type: "json_schema", schema: REVIEW_SCHEMA } },
    messages: [{ role: "user", content: `Sprog: ${a.lang}\n\nFaktaark (JSON):\n${JSON.stringify(a.facts)}\n\nArtikel:\n# ${a.title}\n${a.dek}\n\n${a.body}\n\nOpslag: ${a.social}` }],
  } as Anthropic.Beta.MessageCreateParamsNonStreaming);
  if (res.stop_reason === "refusal") throw new Error("Claude afviste opgaven");
  const out = res.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
  issues = [...issues, ...JSON.parse(out).issues.map((i: Omit<ReviewIssue, "source">) => ({ ...i, source: "review" as const }))];
}
if (flag !== "--rules-only") { a.check = { ...a.check, review: issues }; saveArticle(a); } // kun fuld gennemlæsning gemmes
for (const i of issues) console.log(`${i.severity === "error" ? "FEJL" : "advarsel"} [${i.type}] "${i.quote}"\n  ${i.explanation}\n  Forslag: ${i.fix}`);
console.log(issues.length ? `${issues.length} fund` : "Ingen logikfejl fundet");
