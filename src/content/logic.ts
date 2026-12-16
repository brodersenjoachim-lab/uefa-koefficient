// Verificeringslag 2: logik. Taltjekket (validate.ts) fanger forkerte tal; dette lag fanger
// forkerte eller tomme påstande: selvfølgeligheder, selvmodsigelser og udsagn, der strider mod dataene.
// To dele: faste regler (kører altid, uden API) + en redaktør-gennemlæsning med Claude (REVIEW_SYSTEM).

export type IssueType = "contradiction" | "self-evident" | "non-sequitur" | "unsupported" | "ambiguous" | "overclaim" | "rule-error";
export interface ReviewIssue { quote: string; type: IssueType; severity: "error" | "warning"; explanation: string; fix: string; source: "rule" | "review" }

type Neighbour = { code: string; name: string; clubsInRound?: number };
type FactsLike = { type?: string; neighbours?: Neighbour[]; focusName?: string };

const EN_NAMES: Record<string, string> = {
  Grækenland: "Greece", Tjekkiet: "Czechia", Polen: "Poland", Norge: "Norway", Cypern: "Cyprus", Schweiz: "Switzerland",
  Belgien: "Belgium", Holland: "Netherlands", Tyrkiet: "Turkey", Østrig: "Austria", Skotland: "Scotland", Sverige: "Sweden",
  Kroatien: "Croatia", Serbien: "Serbia", Ukraine: "Ukraine", Israel: "Israel", Rumænien: "Romania", Ungarn: "Hungary",
};
const names = (n: Neighbour, lang: "da" | "en") => (lang === "en" ? [EN_NAMES[n.name] ?? n.name] : [n.name]);

/** Sætninger (groft): splitter på punktum/udråb/spørgsmål efterfulgt af mellemrum + stort bogstav, og på linjeskift. */
export function sentences(text: string): string[] {
  return text.replace(/\{\{asset:[^}]+\}\}/g, "").split(/\n+|(?<=[.!?])\s+(?=[A-ZÆØÅ[])/).map((s) => s.trim()).filter(Boolean);
}

const NOT_PLAYING: Record<"da" | "en", RegExp> = {
  da: /(ingen (klubber|hold|kampe)( i aktion)?|spiller ikke|ikke i aktion|har fri)/i,
  en: /(no (clubs|teams|matches)( playing| in action)?|(is|are) not playing|not in action|does not play|do not play)/i,
};
const CANNOT_PASS: Record<"da" | "en", RegExp> = {
  da: /(\bkan\b[^.,]{0,30}?\bikke\s+(nå\s+|komme\s+)?(forbi|overhale|indhente)|ingen fare)/i,
  en: /(cannot|can't|can not)\s+(pass|overtake|catch)|no threat/i,
};
const ROUND_WORD: Record<"da" | "en", RegExp> = {
  da: /(torsdag|onsdag|tirsdag|i aften|i runden|denne runde)/i,
  en: /(thursday|wednesday|tuesday|tonight|this round|in the round)/i,
};

/**
 * Faste regler for runde-optakter:
 * 1) "X spiller ikke / har ingen klubber i aktion", men X har klubber i runden  -> fejl (strider mod data).
 * 2) "X kan ikke nå forbi i runden", og X har ingen klubber i runden            -> selvfølgelighed.
 * 3) "X kan ikke nå forbi i runden", og X spiller: skal nævne holdet/begrundelsen -> advarsel, hvis ingen grund står i sætningen.
 */
export function ruleChecks(text: string, facts: FactsLike, lang: "da" | "en", clubsByCountry: Record<string, string[]> = {}): ReviewIssue[] {
  if (facts.type !== "round-preview" || !facts.neighbours) return [];
  const out: ReviewIssue[] = [];
  for (const s of sentences(text)) {
    for (const n of facts.neighbours) {
      if (!names(n, lang).some((nm) => s.includes(nm))) continue;
      const playing = (n.clubsInRound ?? 0) > 0;
      const others = facts.neighbours.filter((o) => o !== n && names(o, lang).some((nm) => s.includes(nm)));
      if (NOT_PLAYING[lang].test(s) && playing && others.length === 0)
        out.push({ quote: s, type: "contradiction", severity: "error", source: "rule",
          explanation: `${n.name} har ${n.clubsInRound} klub(ber) i aktion i runden, men sætningen siger, at landet ikke spiller.`,
          fix: "Ret påstanden, så den passer med clubsInRound." });
      if (CANNOT_PASS[lang].test(s) && ROUND_WORD[lang].test(s)) {
        if (!playing)
          out.push({ quote: s, type: "self-evident", severity: "error", source: "rule",
            explanation: `${n.name} har ingen klubber i aktion i runden, så det er en selvfølge, at landet ikke kan rykke i runden.`,
            fix: "Slet sætningen, eller skriv i stedet, hvornår landet kan hente point (fx clubsLater)." });
        else {
          const clubs = clubsByCountry[n.code] ?? [];
          const reason = clubs.some((c) => s.includes(c)) || /(selv|even|fordi|because|bonus|sejr|win)/i.test(s);
          if (!reason)
            out.push({ quote: s, type: "ambiguous", severity: "warning", source: "rule",
              explanation: `${n.name} spiller i runden, men sætningen siger ikke hvem eller hvorfor landet alligevel ikke kan nå forbi. Læseren kan tro, at det er en selvfølge.`,
              fix: "Nævn landets hold i runden og begrundelsen (fx at selv en sejr med maksimal bonus ikke er nok)." });
        }
      }
    }
  }
  return out;
}

export const REVIEW_SYSTEM = `Du er en skeptisk sportsredaktør, der læser korrektur på en artikel om UEFA's koefficient FØR den udgives. Tallene er allerede tjekket maskinelt; din opgave er LOGIKKEN.

Du får faktaarket (JSON, den eneste sandhed) og artiklen. Find sætninger, der:
- contradiction: strider mod faktaarket (fx siger at et land ikke spiller, men clubsInRound > 0; forkert rækkefølge; forkert konsekvens af en placering).
- self-evident: er en tom selvfølgelighed, der får skribenten til at lyde uvidende (fx "X kan ikke rykke op torsdag", når X slet ikke spiller torsdag).
- non-sequitur: drager en konklusion ("altså", "derfor", "therefore", "so") der ikke følger af det, der står før.
- unsupported: påstår noget, som faktaarket ikke dækker (regler, adgangspladser, sikkerhed, fremtid).
- overclaim: lyder mere sikkert end dataene tillader ("sikrer", "med sikkerhed", "will"), fx når konkurrenter har kampe senere (neighbours[].clubsLater).
- ambiguous: kan let misforstås af en læser eller journalist.

Kendte faldgruber i koefficientregnskab: point deles altid med antal hold, landet STARTEDE sæsonen med (teamsTotal), ikke de hold der er tilbage. Placeringsbonus udløses først, når ligafasen er afgjort. Et land uden kampe i runden kan ikke ændre sine point i runden, så det er ikke en nyhed.

Vær streng, men kun med reelle problemer: stil, ordvalg og smag er ikke fejl. Brug severity "error" for alt, der er forkert eller pinligt at udgive, og "warning" for uklarheder. Citér sætningen ordret i quote, og giv en konkret omskrivning i fix (på artiklens sprog, uden nye tal, der ikke står i faktaarket). Svar kun med JSON efter skemaet. Ingen fund = tom liste.`;

export const REVIEW_SCHEMA = {
  type: "object", additionalProperties: false, required: ["issues"],
  properties: {
    issues: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["quote", "type", "severity", "explanation", "fix"],
        properties: {
          quote: { type: "string" },
          type: { type: "string", enum: ["contradiction", "self-evident", "non-sequitur", "unsupported", "ambiguous", "overclaim"] },
          severity: { type: "string", enum: ["error", "warning"] },
          explanation: { type: "string" },
          fix: { type: "string" },
        },
      },
    },
  },
} as const;

/** Tekst til skribenten, når logiktjekket har fundet fejl. */
export function reviewFeedback(issues: ReviewIssue[]): string {
  return issues.map((i) => `- [${i.type}] "${i.quote}": ${i.explanation} Forslag: ${i.fix}`).join("\n");
}
