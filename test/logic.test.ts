import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ruleChecks, sentences } from "../src/content/logic.ts";

const facts = {
  type: "round-preview",
  neighbours: [
    { code: "POL", name: "Polen", clubsInRound: 0 },
    { code: "NOR", name: "Norge", clubsInRound: 1 },
  ],
};
const clubs = { NOR: ["Brann"], POL: ["Lech Poznań"] };

test("selvfølgelighed: land uden kampe 'kan ikke nå forbi torsdag'", () => {
  const issues = ruleChecks("Ifølge vores beregning kan Polen altså ikke nå forbi torsdag.", facts, "da", clubs);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].type, "self-evident");
  assert.equal(issues[0].severity, "error");
});

test("uklar: land der spiller, men sætningen siger ikke hvorfor (den gamle Norge-sætning)", () => {
  const issues = ruleChecks("Ifølge vores beregning kan Norge altså ikke nå forbi torsdag, men Norge kan hente point i januar.", facts, "da", clubs);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].type, "ambiguous");
});

test("ok: begrundet sætning om land der spiller", () => {
  const s = "Bagfra er der heller ingen fare torsdag: Norge har kun Brann i aktion, og selv en norsk sejr med den størst mulige placeringsbonus er ikke nok til at indhente Danmark.";
  assert.deepEqual(ruleChecks(s, facts, "da", clubs), []);
});

test("selvmodsigelse: siger at et land ikke spiller, men det har klubber i runden", () => {
  const issues = ruleChecks("Norge har ingen klubber i aktion torsdag.", facts, "da", clubs);
  assert.equal(issues[0].type, "contradiction");
  assert.deepEqual(ruleChecks("Polen har ingen klubber i aktion torsdag.", facts, "da", clubs), []);
});

test("engelsk: Norway cannot pass on Thursday uden begrundelse", () => {
  const issues = ruleChecks("By our calculation, Norway cannot pass Denmark on Thursday.", facts, "en", clubs);
  assert.equal(issues[0]?.type, "ambiguous");
  assert.equal(ruleChecks("Poland cannot pass Denmark on Thursday.", facts, "en", clubs)[0]?.type, "self-evident");
});

test("torsdagens to artikler består de faste logikregler", () => {
  for (const f of ["2026-12-17-optakt-danmark", "2026-12-17-denmark-uefa-ranking-preview"]) {
    const a = JSON.parse(readFileSync(`data/articles/${f}.json`, "utf8"));
    const issues = ruleChecks(a.body, a.facts, a.lang, { NOR: ["Brann"], CZE: ["Jablonec"], GRE: ["Panathinaikos"], CYP: ["Pafos"], SUI: ["Lugano"] });
    assert.deepEqual(issues.filter((i) => i.severity === "error"), [], f);
    assert.deepEqual(issues, [], `${f}: ${JSON.stringify(issues)}`);
  }
});

test("sentences splitter afsnit og sætninger", () => {
  assert.deepEqual(sentences("A b. C d!\n\n{{asset:x}}\nE f"), ["A b.", "C d!", "E f"]);
});

import { accessChanges, entry } from "../src/content/access.ts";
test("adgangsliste: nr. 12 i stedet for 13 (Danmark)", () => {
  assert.deepEqual(entry(12).cup, ["UEL", "PO"]);
  assert.deepEqual(entry(13).cup, ["UEL", "Q3"]);
  const ch = accessChanges(13, 12, "da", "DEN");
  assert.deepEqual(ch.map((c) => c.slot), ["Nr. 3", "Pokalvinderen"]);
  assert.ok(ch.every((c) => c.better));
  assert.equal(ch[1].to, "Europa League, playoff-runden");
  assert.equal(accessChanges(13, 14, "da", "DEN").length, 0);
});
