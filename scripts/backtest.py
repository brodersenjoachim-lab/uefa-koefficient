"""Validering af prognosemetoden på 2024/25 og 2025/26 (samme turneringsformat som nu).

Brug: python3 -I scripts/backtest.py   (kræver .cache/bt/rank-decYYYY.json, se nedenfor)
       node scripts/backtest.ts

1. Regeltjek: landets sæsonkoefficient midt i december (Wikipedia-version) + de point, vores regler giver
   for alle kampe derefter (resten af ligafasen, placeringsbonus, playoff, 1/8 til finale, rundebonus),
   skal give UEFA's endelige sæsonkoefficient.
2. Kampmodel: styrkemodellens 1X2-sandsynligheder for alle kampe efter december mod de faktiske resultater
   (Brier, log-loss, kalibrering) sammenlignet med en naiv model (kun hjemmebane).
3. Skriver scenarie-filer, som backtest.ts kører Monte Carlo-prognosen på og sammenligner med den
   faktiske slutrangliste.

Ranglisten midt i december hentes med:
  python3 -I scripts/wiki_revision.py "UEFA coefficient" 2024-12-16T12:00:00Z .cache/bt/coef-dec2024.txt
  python3 -I scripts/parse_wiki_ranking.py .cache/bt/coef-dec2024.txt .cache/bt/rank-dec2024.json
(og tilsvarende for 2025).
"""
import json, math, os, sys
from collections import defaultdict
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import club_history as ch

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = lambda *p: os.path.join(root, *p)
BT = P(".cache", "bt")
HIST = json.load(open(P("data", "history.json"), encoding="utf-8"))["seasons"]
SLOPE = float(os.environ.get("BT_SLOPE", "1.1"))
KO = {"UCL": 1.5, "UEL": 1, "UECL": 0.5}
MAIN = ("LP", "KPO", "R16", "QF", "SF", "F")
SEASONS = [("2024–25", "2024/25", 2024), ("2025–26", "2025/26", 2025)]

def pos_bonus(comp, pos):
    return ch.POS_BONUS(comp, pos)

def mp(g, og): return 2 if g > og else 1 if g == og else 0

def probs(d):
    pd = max(0.18, 0.28 - 0.06 * min(abs(d), 1.7))
    ph = (1 - pd) / (1 + math.exp(-SLOPE * d))
    return [ph, pd, 1 - pd - ph]

report = {"seasons": []}
for season, key, year in SEASONS:
    dec = json.load(open(os.path.join(BT, f"rank-dec{year}.json"), encoding="utf-8"))
    cutoff = {2024: "2024-12-12", 2025: "2025-12-11"}[year]
    matches, tables = ch.parse_season(season)
    main = [m for m in matches if m["round"] in MAIN]
    after = [m for m in main if m["date"] > cutoff]
    before_lp = [m for m in main if m["round"] == "LP" and m["date"] <= cutoff]
    assoc_dec = {a["code"]: a for a in dec["associations"]}
    final = {a["code"]: a for a in HIST[key]["associations"]}
    teams = {a["code"]: a["teamsTotal"] for a in dec["associations"]}

    # --- 1. Regeltjek ---
    add = defaultdict(float)
    for m in after:
        hc, ac = m["home"][:3], m["away"][:3]
        add[hc] += mp(m["hg"], m["ag"]); add[ac] += mp(m["ag"], m["hg"])
    for comp in ("UCL", "UEL", "UECL"):
        order = tables[(comp, "LP")]
        for i, cid in enumerate(order):
            add[cid[:3]] += pos_bonus(comp, i + 1)
        for rnd in ("R16", "QF", "SF", "F"):
            reached = {c for m in main if m["comp"] == comp and m["round"] == rnd for c in (m["home"], m["away"])}
            for cid in reached: add[cid[:3]] += KO[comp]
    rows = []
    for code, a in assoc_dec.items():
        cur = list(a["seasons"].values())[-1]
        pred = math.floor((cur * teams[code] + add[code]) / teams[code] * 1000 + 1e-6) / 1000 if teams[code] else cur
        off = final[code]["seasons"][key] if code in final else None
        rows.append((code, cur, round(pred, 3), off, None if off is None else round(pred - off, 3)))
    diffs = [r for r in rows if r[4] is not None and abs(r[4]) > 0.01]

    # --- 2. Kampmodel (styrke ved cutoff) ---
    total_dec = {c: a["total"] for c, a in assoc_dec.items()}
    prior = defaultdict(float); nprior = 0
    for s2, k2, y2 in [("2022–23", "", 0), ("2023–24", "", 0), ("2024–25", "", 0)]:
        if s2 >= season: continue
        ms2, t2 = ch.parse_season(s2)
        for cid, v in ch.season_points(s2, ms2, t2).items(): prior[cid] += v
        nprior += 1
    ppg = defaultdict(lambda: [0, 0])
    for m in before_lp:
        for cid, g, og in ((m["home"], m["hg"], m["ag"]), (m["away"], m["ag"], m["hg"])):
            ppg[cid][0] += 3 if g > og else 1 if g == og else 0; ppg[cid][1] += 1
    def strength(cid):
        code = cid[:3]
        lt = math.log(max(total_dec.get(code, 1), 1))
        club = prior.get(cid, 0) * 4 / max(nprior, 1) + mp_cur(cid)
        lc = math.log(max(club, 0.2 * total_dec.get(code, 1), 1))
        p, n = ppg[cid]
        return 0.5 * lt + 0.5 * lc + 0.45 * (p / n if n else 1.2)
    cur_pts = defaultdict(float)
    for m in before_lp:
        cur_pts[m["home"]] += mp(m["hg"], m["ag"]); cur_pts[m["away"]] += mp(m["ag"], m["hg"])
    def mp_cur(cid): return cur_pts.get(cid, 0)
    lp_clubs = sorted({c for m in main if m["round"] == "LP" for c in (m["home"], m["away"])})
    S = {c: strength(c) for c in lp_clubs}
    brier = logl = brier0 = logl0 = 0; n = 0
    buckets = defaultdict(lambda: [0, 0.0, 0])
    base = [0.45, 0.26, 0.29]
    for m in after:
        if m["home"] not in S or m["away"] not in S: continue
        neutral = m["round"] == "F"
        p = probs(S[m["home"]] - S[m["away"]] + (0 if neutral else 0.3))
        y = [1 if m["hg"] > m["ag"] else 0, 1 if m["hg"] == m["ag"] else 0, 1 if m["hg"] < m["ag"] else 0]
        brier += sum((p[i] - y[i]) ** 2 for i in range(3)); brier0 += sum((base[i] - y[i]) ** 2 for i in range(3))
        logl -= math.log(max(sum(p[i] * y[i] for i in range(3)), 1e-9)); logl0 -= math.log(sum(base[i] * y[i] for i in range(3)))
        for i in (0, 2):
            b = min(int(p[i] * 10), 9); buckets[b][0] += 1; buckets[b][1] += p[i]; buckets[b][2] += y[i]
        n += 1
    calib = [{"bucket": f"{b*10}-{b*10+10}%", "n": v[0], "predicted": round(v[1] / v[0], 3), "actual": round(v[2] / v[0], 3)}
             for b, v in sorted(buckets.items())]

    # --- 3. Scenarie til Monte Carlo ---
    clubs = [{"id": c, "name": c[4:], "short": c[4:], "association": c[:3], "competition": next(m["comp"] for m in main if c in (m["home"], m["away"]) and m["round"] == "LP"),
              "active": True, "points": 0, "strength": round(S[c], 3)} for c in lp_clubs]
    for code, a in assoc_dec.items():
        cur = list(a["seasons"].values())[-1]
        clubs.append({"id": f"{code}:__rest", "name": "rest", "short": "rest", "association": code, "competition": "UECL",
                      "active": False, "points": cur * teams[code] + 0.0005 * teams[code]})
    # Ligafasekampe: point før cutoff ligger i "rest" (de er med i sæsonkoefficienten)
    lp = []
    for i, m in enumerate([m for m in main if m["round"] == "LP"]):
        played = m["date"] <= cutoff
        mm = {"id": f"{m['comp']}-{i}", "competition": m["comp"], "date": m["date"], "home": m["home"], "away": m["away"],
              "homeGoals": m["hg"] if played else None, "awayGoals": m["ag"] if played else None}
        if not played:
            pr = probs(S[m["home"]] - S[m["away"]] + 0.3)
            mm["odds"] = {"source": "placeholder", "probs": [round(x, 3) for x in pr]}
        lp.append(mm)
    # rest-klubben må ikke tælle ligafasepoint før cutoff dobbelt: træk dem fra
    for c in clubs:
        if c["id"].endswith("__rest"):
            c["points"] -= sum(mp(m["hg"], m["ag"]) * (m["home"][:3] == c["association"]) + mp(m["ag"], m["hg"]) * (m["away"][:3] == c["association"]) for m in before_lp)
    for c in clubs:
        if not c["id"].endswith("__rest"):
            c["points"] = sum(mp(m["hg"], m["ag"]) for m in before_lp if m["home"] == c["id"]) + sum(mp(m["ag"], m["hg"]) for m in before_lp if m["away"] == c["id"])
    scen = {"season": key, "associations": [{"code": c, "name": a["name"], "rank": a["rank"],
            "seasons": {k.replace("–", "/"): v for k, v in a["seasons"].items()}, "total": a["total"], "teamsTotal": teams[c],
            "teamsActive": a["teamsActive"]} for c, a in assoc_dec.items()],
            "clubs": clubs, "leaguePhase": lp,
            "actual": {c: {"rank": a["rank"], "total": a["total"], "season": a["seasons"][key]} for c, a in final.items()}}
    json.dump(scen, open(os.path.join(BT, f"scenario-{year}.json"), "w", encoding="utf-8"), ensure_ascii=False)
    report["seasons"].append({"season": key, "cutoff": cutoff, "matchesAfter": len(after),
        "rulesCheck": {"associations": len(rows), "within0.01": len(rows) - len(diffs), "diffs": diffs},
        "matchModel": {"n": n, "brier": round(brier / n, 4), "brierHomeOnly": round(brier0 / n, 4),
                        "logloss": round(logl / n, 4), "loglossHomeOnly": round(logl0 / n, 4), "calibration": calib}})
json.dump(report, open(os.path.join(BT, "report-py.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
for s in report["seasons"]:
    print(s["season"], "regeltjek:", s["rulesCheck"]["within0.01"], "/", s["rulesCheck"]["associations"], "afvigelser:", s["rulesCheck"]["diffs"][:8])
    mm = s["matchModel"]; print("  kampmodel n=%d brier %.4f (naiv %.4f) logloss %.4f (naiv %.4f)" % (mm["n"], mm["brier"], mm["brierHomeOnly"], mm["logloss"], mm["loglossHomeOnly"]))
    print("  kalibrering:", [(c["bucket"], c["n"], c["predicted"], c["actual"]) for c in mm["calibration"]])
