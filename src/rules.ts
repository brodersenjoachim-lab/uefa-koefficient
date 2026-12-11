// UEFA's regler for landekoefficienten (sæson 2024/25 til 2026/27).
// Kilde: UEFA-reglementer, afsnit D.3, D.5 og D.7.
// Bonus for placering i ligafasen er sat ud fra offentligt tilgængelige
// opsummeringer og SKAL verificeres mod UEFA's officielle sæsontal (se test/verify).

export type Competition = "UCL" | "UEL" | "UECL";

export const MATCH_POINTS = {
  main: { win: 2, draw: 1, loss: 0 },
  qualifying: { win: 1, draw: 0.5, loss: 0 },
} as const;

// D.7: kampe der kun spilles én gang (ikke finalen).
export const SINGLE_LEG_POINTS = {
  main: { winRegularOrExtra: 3, drawAfterExtra: 2, lossRegularOrExtra: 1 },
  qualifying: { winRegularOrExtra: 1.5, drawAfterExtra: 1, lossRegularOrExtra: 0.5 },
} as const;

export const PARTICIPATION_BONUS: Record<Competition, number> = {
  UCL: 6,
  UEL: 0,
  UECL: 0,
};

// Bonus pr. knockoutrunde nået: 1/8-finale, kvartfinale, semifinale, finale.
export const KNOCKOUT_ROUND_BONUS: Record<Competition, number> = {
  UCL: 1.5,
  UEL: 1,
  UECL: 0.5,
};

export type KnockoutRound = "R16" | "QF" | "SF" | "F";
export const KNOCKOUT_ROUNDS: KnockoutRound[] = ["R16", "QF", "SF", "F"];

// Bonus for slutplacering i ligafasen (1-36). Placering 25-36 giver 0.
export function leaguePositionBonus(comp: Competition, position: number): number {
  if (!Number.isInteger(position) || position < 1 || position > 36) {
    throw new Error(`Ugyldig placering: ${position}`);
  }
  if (position > 24) return 0;
  if (comp === "UECL") {
    // 24.-9. plads: 0,125 pr. plads; 8.-1. plads: 0,25 pr. plads (maks. 4).
    if (position >= 9) return (25 - position) * 0.125;
    return 16 * 0.125 + (9 - position) * 0.25;
  }
  // UCL og UEL: 0,25 pr. plads fra 24. (0,25) op til 1. (6).
  return (25 - position) * 0.25;
}

// Koefficienter beregnes med tre decimaler og afrundes altid nedad.
export function truncate3(x: number): number {
  return Math.floor(x * 1000 + 1e-9) / 1000;
}
