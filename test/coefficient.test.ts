import { test } from "node:test";
import assert from "node:assert/strict";
import { leaguePositionBonus, truncate3 } from "../src/rules.ts";
import {
  associationSeason,
  bonusPointsFor,
  fiveYearRanking,
  matchPointsFor,
  type Match,
} from "../src/coefficient.ts";

const m = (o: Partial<Match>): Match => ({
  id: "x", competition: "UECL", phase: "main", homeClubId: "A", awayClubId: "B",
  homeGoals: 1, awayGoals: 0, ...o,
});

test("kamppoint i hovedturnering og kvalifikation", () => {
  assert.equal(matchPointsFor(m({}), "A"), 2);
  assert.equal(matchPointsFor(m({}), "B"), 0);
  assert.equal(matchPointsFor(m({ homeGoals: 1, awayGoals: 1 }), "B"), 1);
  assert.equal(matchPointsFor(m({ phase: "qualifying" }), "A"), 1);
  assert.equal(matchPointsFor(m({ phase: "qualifying", homeGoals: 2, awayGoals: 2 }), "A"), 0.5);
  assert.equal(matchPointsFor(m({ homeGoals: null, awayGoals: null }), "A"), 0);
});

test("ligafase-bonus", () => {
  assert.equal(leaguePositionBonus("UCL", 1), 6);
  assert.equal(leaguePositionBonus("UCL", 24), 0.25);
  assert.equal(leaguePositionBonus("UCL", 25), 0);
  assert.equal(leaguePositionBonus("UECL", 1), 4);
  assert.equal(leaguePositionBonus("UECL", 9), 2);
  assert.equal(leaguePositionBonus("UECL", 24), 0.125);
});

test("samlet bonus for en CL-klub i kvartfinalen", () => {
  // 6 deltagelse + 3. plads (5,5) + 1/8 og KF (2 x 1,5)
  const b = bonusPointsFor({
    clubId: "A",
    leaguePhase: [{ competition: "UCL", position: 3 }],
    knockout: [{ competition: "UCL", reached: "QF" }],
  });
  assert.equal(b, 6 + 5.5 + 3);
});

test("landekoefficient deles med antal klubber og afrundes nedad", () => {
  const res = associationSeason({
    season: "test",
    clubs: [
      { id: "A", name: "A", association: "DEN" },
      { id: "B", name: "B", association: "NOR" },
      { id: "C", name: "C", association: "DEN" },
      { id: "D", name: "D", association: "DEN" },
    ],
    matches: [m({ homeClubId: "A", awayClubId: "B" }), m({ id: "y", homeClubId: "C", awayClubId: "B" })],
    progress: [],
  });
  const den = res.find((r) => r.association === "DEN")!;
  assert.equal(den.totalPoints, 4);
  assert.equal(den.coefficient, 1.333);
  assert.equal(truncate3(2 / 3), 0.666);
});

test("5-års rangliste bruger kun de seneste fem sæsoner", () => {
  const rows = fiveYearRanking({
    "2020/21": { DEN: 100 },
    "2021/22": { DEN: 1, NOR: 2 },
    "2022/23": { DEN: 1, NOR: 2 },
    "2023/24": { DEN: 1, NOR: 2 },
    "2024/25": { DEN: 1, NOR: 2 },
    "2025/26": { DEN: 1.5, NOR: 0 },
  });
  assert.equal(rows[0].association, "NOR");
  assert.equal(rows[0].total, 8);
  assert.equal(rows[1].total, 5.5);
});
