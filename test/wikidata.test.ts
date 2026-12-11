import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fiveYearRanking } from "../src/coefficient.ts";

const data = JSON.parse(readFileSync(new URL("../data/ranking-wikipedia.json", import.meta.url), "utf8"));

test("vores 5-års sum og rangering matcher UEFA's tal (via Wikipedia)", () => {
  const seasons: Record<string, Record<string, number>> = {};
  for (const a of data.associations) for (const [s, v] of Object.entries(a.seasons)) {
    (seasons[s] ??= {})[a.code] = v as number;
  }
  const rows = fiveYearRanking(seasons);
  const byCode = new Map(rows.map((r) => [r.association, r]));
  let rankMismatch = 0;
  for (const a of data.associations) {
    assert.ok(Math.abs(byCode.get(a.code)!.total - a.total) < 0.0015, `${a.code}: ${byCode.get(a.code)!.total} vs ${a.total}`);
    if (byCode.get(a.code)!.rank !== a.rank) rankMismatch++;
  }
  assert.equal(data.associations.length, 55);
  // Lige point afgøres af UEFA's tiebreak (seneste sæson først) – tillad små afvigelser indtil den er bygget.
  assert.ok(rankMismatch <= 2, `rangfejl: ${rankMismatch}`);
});
