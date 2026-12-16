// Sætter en kladde til "published" og skriver PR-tekst (artiklen som læsbar markdown) til stdout.
// Brug: node scripts/publish-article.ts <slug> [--pr-body]
import { loadArticle, saveArticle } from "../src/content/store.ts";
const [slug, flag] = process.argv.slice(2);
const a = loadArticle(slug);
if (flag === "--pr-body") {
  const warn = a.check.ok ? "Taltjek: alle tal findes i faktaarket." :
    `**Taltjek fandt ${a.check.unknown.length} tal, der ikke står i faktaarket:**\n` + a.check.unknown.map((u) => `- ${u.value}: "…${u.context}…"`).join("\n");
  console.log(`Ny artikel klar til godkendelse. **Merge = udgiv på coefficientindex.com.** Ret teksten direkte i \`data/articles/${slug}.json\`, eller luk PR'en for at droppe den.\n\n${warn}\n\n---\n\n# ${a.title}\n\n_${a.dek}_\n\n${a.body}\n\n---\n\n**Opslag til sociale medier:** ${a.social}\n`);
} else {
  a.status = "published";
  a.publishedAt = new Date().toISOString();
  saveArticle(a);
  console.log(`Udgivet: ${slug}`);
}
