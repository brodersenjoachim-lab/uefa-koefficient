import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { previewFacts } from "../src/content/facts.ts";
import { checkNumbers, checkArticle } from "../src/content/validate.ts";
import { buildPitches, assetsFor } from "../src/content/angles.ts";

const data = JSON.parse(readFileSync("data/site-data.json", "utf8"));

test("faktaark for næste runde har konsistente tal", () => {
  const f = previewFacts(data, "DEN");
  if (!f) return; // ingen kommende kampe
  assert.equal(f.focus, "DEN");
  for (const n of f.neighbours) assert.ok(Math.abs(n.rank - f.country.rank) <= 3);
  for (const c of f.clubMatches) for (const o of c.outcomes) {
    assert.ok(o.positionBest <= o.positionWorst);
    assert.ok(o.bonusCountryPointsMin <= o.bonusCountryPointsMax);
  }
  const [best, , worst] = f.scenarios;
  assert.ok(best.rank <= worst.rank && best.total >= worst.total);
});

test("taltjek fanger opfundne tal og accepterer tal fra faktaarket", () => {
  const facts = { total: 44.056, gap: -1.444, date: "2026-12-17", rank: 13 };
  assert.ok(checkNumbers("Danmark er nr. 13 med 44,056 point, 1,444 foran. Kampen 17. december 2026.", facts).ok);
  const bad = checkNumbers("Danmark har 45,1 point og 37 procent chance.", facts);
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.unknown.map((u) => u.value), [45.1, 37]);
});

test("udgivne/kladde-artikler består taltjekket", async () => {
  const { readdirSync, existsSync } = await import("node:fs");
  if (!existsSync("data/articles")) return;
  for (const f of readdirSync("data/articles").filter((x) => x !== "index.json")) {
    const a = JSON.parse(readFileSync(`data/articles/${f}`, "utf8"));
    const r = checkNumbers([a.title, a.dek, a.body, a.social].join("\n").replace(/\{\{asset:[^}]*\}\}/g, ""), { f: a.facts, a: a.assets ?? {} }, a.lang);
    assert.ok(r.ok, `${f}: ${JSON.stringify(r.unknown)}`);
    for (const m of a.body.matchAll(/\{\{asset:([^}]+)\}\}/g)) assert.ok(a.assets?.[m[1]], `${f}: mangler blok ${m[1]}`);
  }
});

const history = JSON.parse(readFileSync("data/history.json", "utf8"));

test("forslag: unikke id'er, Danmark først, højst 10", () => {
  const p = buildPitches(data, history);
  assert.ok(p.length > 0 && p.length <= 10);
  assert.equal(new Set(p.map((x) => x.id)).size, p.length);
  assert.equal(p[0].country, "DEN");
});

test("artikeltjek fanger ukendte blokke og links", () => {
  const f = previewFacts(data, "DEN");
  if (!f) return;
  const assets = assetsFor(f, data, history, "da");
  const r = checkArticle({ title: "T", dek: "D", social: "S", body: "{{asset:status}}\n{{asset:findesikke}}\n[x](/da/hemmelig) [y](https://example.com)" },
    { facts: f, assets, lang: "da", internal: ["/da"], external: [] });
  assert.equal(r.ok, false);
  assert.equal(r.problems.length, 3);
});
