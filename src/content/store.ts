// Artikellager i repoet: data/articles/<slug>.json + index.json (uden brødtekst/faktaark).
// Sitet læser index.json og den enkelte artikel via raw.githubusercontent.com / jsDelivr.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";

export type ArticleStatus = "draft" | "published" | "rejected";
export interface Research {
  similarArticles: { outlet: string; title: string; url: string; date: string; angle: string; terms?: string[] }[];
  journalists: { name: string; outlet: string; articleUrl: string }[];
  keywords: string[];
  externalLinks: { url: string; title: string; why: string }[];
  outreach: { outlet: string; contact: string; why: string }[];
  summary: string;
}
export interface Article {
  slug: string; lang: "da" | "en"; type: "round-preview" | "round-report" | "country-status"; focus: string; status: ArticleStatus;
  pitchId?: string; translationKey?: string; translations?: Partial<Record<"da" | "en", string>>; createdAt: string; publishedAt?: string; updatedAt?: string; roundFrom: string; roundTo: string;
  title: string; dek: string; body: string; social: string; keywords: string[];
  seoTitle?: string; metaDescription?: string;
  author: string; model: string; assets?: Record<string, unknown>; research?: Research;
  check: { ok: boolean; problems?: string[]; unknown: { value: number; context: string }[]; review?: import("./logic.ts").ReviewIssue[] }; facts: unknown;
}

const DIR = "data/articles";

export function saveArticle(a: Article) {
  mkdirSync(DIR, { recursive: true });
  a.updatedAt = new Date().toISOString(); // til dateModified i article markup
  writeFileSync(`${DIR}/${a.slug}.json`, JSON.stringify(a, null, 2) + "\n");
  rebuildIndex();
}

export function loadArticle(slug: string): Article {
  return JSON.parse(readFileSync(`${DIR}/${slug}.json`, "utf8"));
}

export function rebuildIndex() {
  const list = readdir().map(loadArticle)
    .map(({ body, facts, check, social, assets, research, ...meta }) => meta)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  writeFileSync(`${DIR}/index.json`, JSON.stringify({ updatedAt: new Date().toISOString(), articles: list }, null, 2) + "\n");
}

function readdir() {
  return existsSync(DIR) ? readdirSync(DIR).filter((f) => f.endsWith(".json") && f !== "index.json").map((f) => f.slice(0, -5)) : [];
}
