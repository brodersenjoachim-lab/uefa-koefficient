// Sætter en kladde til "published", eller skriver PR-tekst: artiklen som læsbar markdown med blokke,
// tjekresultat, research og outreach-forslag.  Brug: node scripts/publish-article.ts <slug> [--pr-body]
import { loadArticle, saveArticle } from "../src/content/store.ts";
import type { Asset } from "../src/content/angles.ts";

const [slug, flag] = process.argv.slice(2);
const a = loadArticle(slug);

const md = (x: Asset): string => {
  if (x.kind === "factbox") return `> **${x.title}**\n${x.items.map((i) => `> - ${i.label}: **${i.value}**`).join("\n")}`;
  if (x.kind === "table") return `**${x.title}**\n\n| ${x.columns.join(" | ")} |\n|${x.columns.map(() => "---").join("|")}|\n${x.rows.map((r) => `| ${r.join(" | ")} |`).join("\n")}`;
  return `**📊 Graf (${x.chart}): ${x.title}**\n\n| ${x.series.map((s) => s.name).join(" | ")} | |\n|---|---|\n${x.series[0].data.map((p) => `| ${p.x} | ${p.y} |`).join("\n")}`;
};
const body = a.body.replace(/^\{\{asset:([^}]+)\}\}$/gm, (_, k) => (a.assets?.[k] ? md(a.assets[k] as Asset) : `**[mangler blok ${k}]**`));

if (flag === "--pr-body") {
  const c = a.check;
  const problems = c.problems ?? c.unknown.map((u) => `Tallet ${u.value} findes ikke i faktaarket`);
  const check = c.ok ? "✅ Tjek: alle tal står i faktaarket, alle blokke og links er gyldige." : `⚠️ **Tjekket fandt ${problems.length} problem(er) – ret før merge:**\n${problems.map((p) => "- " + p).join("\n")}`;
  const rv = c.review;
  const review = !rv ? "🔎 Logiktjek: ikke kørt for denne artikel." : rv.length === 0 ? "🔎 Logiktjek: ingen selvfølgeligheder, selvmodsigelser eller udokumenterede påstande fundet."
    : `🔎 **Logiktjek (${rv.filter((i) => i.severity === "error").length} fejl, ${rv.filter((i) => i.severity === "warning").length} advarsler):**\n${rv.map((i) => `- ${i.severity === "error" ? "❌" : "⚠️"} *${i.type}* – "${i.quote}"\n  ${i.explanation} **Forslag:** ${i.fix}`).join("\n")}`;
  const r = a.research;
  const research = r ? `## Research\n${r.summary}\n\n**Lignende artikler**\n${r.similarArticles.map((s) => `- ${s.outlet}: [${s.title}](${s.url}) (${s.date}) – ${s.angle}`).join("\n") || "- ingen fundet"}\n\n**Søgeord:** ${r.keywords.join(", ") || "–"}\n\n## Outreach-forslag\n${r.outreach.map((o) => `- **${o.outlet}** (${o.contact}): ${o.why}`).join("\n") || "- ingen"}\n\n**Journalister, der har skrevet om emnet**\n${r.journalists.map((j) => `- ${j.name}, ${j.outlet} ([artikel](${j.articleUrl}))`).join("\n") || "- ingen fundet"}` : "";
  console.log(`Ny artikel klar til godkendelse. **Merge = udgiv på coefficientindex.com.** Ret teksten i \`data/articles/${slug}.json\`, eller luk PR'en for at droppe den.\n\n${check}\n\n${review}\n\n**SEO-titel:** ${a.seoTitle ?? a.title}\n**Meta description:** ${a.metaDescription ?? a.dek}\n**Søgeord:** ${a.keywords.join(", ")}\n\n---\n\n# ${a.title}\n\n_${a.dek}_\n\n${body}\n\n---\n\n**Opslag til sociale medier:** ${a.social}\n\n${research}\n`);
} else {
  a.status = "published";
  a.publishedAt = new Date().toISOString();
  saveArticle(a);
  console.log(`Udgivet: ${slug}`);
}
