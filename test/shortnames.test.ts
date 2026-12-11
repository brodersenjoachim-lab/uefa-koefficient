import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const short = JSON.parse(readFileSync(new URL("../data/club-short-names.json", import.meta.url), "utf8")).names;
const clubs = JSON.parse(readFileSync(new URL("../data/clubs-2026-27.json", import.meta.url), "utf8")).clubs;
test("alle klubber har et kort navn på højst 12 tegn", () => {
  const long = clubs.map((c: any) => short[c.name] ?? c.name).filter((n: string) => [...n].length > 12);
  assert.deepEqual(long, [], `Tilføj korte navne i data/club-short-names.json: ${long.join(", ")}`);
});
