import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { previewFacts } from "../src/content/facts.ts";
import { checkNumbers } from "../src/content/validate.ts";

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
    const r = checkNumbers([a.title, a.dek, a.body, a.social].join("\n"), a.facts, a.lang);
    assert.ok(r.ok, `${f}: ${JSON.stringify(r.unknown)}`);
  }
});
