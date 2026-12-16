// Content-motor, trin 1: laver artikelforslag og skriver issue-tekst med afkrydsningsbokse.
// Brug: node scripts/pitches.ts [--issue-body]   -> data/pitches/latest.json
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { buildPitches, type History } from "../src/content/angles.ts";

const data = JSON.parse(readFileSync("data/site-data.json", "utf8"));
const history: History = JSON.parse(readFileSync("data/history.json", "utf8"));
const pitches = buildPitches(data, history);
// "Runde" forslagene hører til: næste runde (optakt) ellers seneste runde
const tag = pitches[0]?.id.slice(0, 10) ?? new Date().toISOString().slice(0, 10);
mkdirSync("data/pitches", { recursive: true });
const prev = existsSync("data/pitches/latest.json") ? JSON.parse(readFileSync("data/pitches/latest.json", "utf8")) : null;
const out = { tag, generatedAt: new Date().toISOString(), issuedFor: prev?.issuedFor ?? null, pitches };
writeFileSync("data/pitches/latest.json", JSON.stringify(out, null, 2) + "\n");

if (process.argv.includes("--issue-body")) {
  const lines = pitches.map((p) => `- [ ] **${p.angle}** <!-- pitch:${p.id} -->\n  ${p.why} _(${p.lang === "da" ? "dansk" : "engelsk"} · ${p.countryName})_`);
  console.log(`Sæt kryds ved de forslag, der skal skrives. Motoren researcher, skriver artiklen og åbner en PR til godkendelse. Intet udgives uden din merge.\n\n${lines.join("\n")}\n\n_Forslag genereret ${out.generatedAt.slice(0, 16).replace("T", " ")} UTC ud fra data pr. ${data.asOf}._`);
}
if (process.argv.includes("--needs-issue")) console.log(prev?.issuedFor === tag ? "no" : "yes");
