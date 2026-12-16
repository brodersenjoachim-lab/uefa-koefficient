// Artikellager i repoet: data/articles/<slug>.json + index.json (uden brødtekst/faktaark).
// Sitet læser index.json og den enkelte artikel via raw.githubusercontent.com / jsDelivr.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";

export type ArticleStatus = "draft" | "published" | "rejected";
export interface Article {
  slug: string; lang: "da" | "en"; type: "round-preview" | "round-report"; focus: string; status: ArticleStatus;
  createdAt: string; publishedAt?: string; roundFrom: string; roundTo: string;
  title: string; dek: string; body: string; social: string; keywords: string[];
  author: string; model: string; check: { ok: boolean; unknown: { value: number; context: string }[] }; facts: unknown;
}

const DIR = "data/articles";

export function saveArticle(a: Article) {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(`${DIR}/${a.slug}.json`, JSON.stringify(a, null, 2) + "\n");
  rebuildIndex();
}

export function loadArticle(slug: string): Article {
  return JSON.parse(readFileSync(`${DIR}/${slug}.json`, "utf8"));
}

export function rebuildIndex() {
  const list = readdir().map(loadArticle)
    .map(({ body, facts, check, social, ...meta }) => meta)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  writeFileSync(`${DIR}/index.json`, JSON.stringify({ updatedAt: new Date().toISOString(), articles: list }, null, 2) + "\n");
}

function readdir() {
  return existsSync(DIR) ? readdirSync(DIR).filter((f) => f.endsWith(".json") && f !== "index.json").map((f) => f.slice(0, -5)) : [];
}
