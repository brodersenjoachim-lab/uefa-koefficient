// Afgør om en spillerunde er i gang, så prognosen kun regnes om efter færdigspillede runder.
// Kampenes tider (leaguePhase[].time) er dansk tid (CET/CEST).

type Match = { date: string; time?: string; homeGoals: number | null; awayGoals?: number | null };

/** Dansk dato og klokkeslæt ("YYYY-MM-DD", "HH:MM") for et tidspunkt. */
export function copenhagen(now: Date): { date: string; time: string } {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

const played = (m: Match) => m.homeGoals != null;

/** En runde (alle kampe på samme dato) er i gang, når mindst én af dens kampe er sparket i gang,
 *  og mindst én af dens kampe mangler et resultat. Kun de seneste 2 døgn tælles med,
 *  så en udsat kamp ikke fryser prognosen. */
export function roundInProgress(matches: Match[], now: Date): string | null {
  const cph = copenhagen(now);
  const yesterday = copenhagen(new Date(now.getTime() - 86400000)).date;
  const byDate = new Map<string, Match[]>();
  for (const m of matches) {
    if (m.date < yesterday || m.date > cph.date) continue;
    (byDate.get(m.date) ?? byDate.set(m.date, []).get(m.date)!).push(m);
  }
  for (const [date, ms] of [...byDate].sort()) {
    const started = ms.some(m => played(m) || date < cph.date || (m.time ?? "00:00") <= cph.time);
    if (started && ms.some(m => !played(m))) return date;
  }
  return null;
}

/** Datoen for den seneste runde, hvor alle kampe har resultat. */
export function lastCompletedRound(matches: Match[]): string | null {
  const byDate = new Map<string, boolean>();
  for (const m of matches) byDate.set(m.date, (byDate.get(m.date) ?? true) && played(m));
  const done = [...byDate].filter(([, ok]) => ok).map(([d]) => d).sort();
  return done.at(-1) ?? null;
}
