"""Klubbernes bidrag til landekoefficienten i afsluttede sæsoner (til ranglistens klubbokse).
Brug: python3 -I scripts/season_tiles.py  -> data/season-clubs.json
Landepoint pr. klub: alle kampe (kvalifikation/playoff halv vægt) + bonusser. Valideres mod history.json."""
import json, math, os, sys
from collections import defaultdict
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import club_history as ch

HALF = {"PR", "Q1", "Q2", "Q3", "PO"}
RANK = {"UCL": 3, "UEL": 2, "UECL": 1}

def season_clubs(season):
    matches, tables = ch.parse_season(season)
    new = int(season[:4]) >= 2024
    by = defaultdict(list)
    for m in matches:
        for cid in (m["home"], m["away"]): by[cid].append(m)
    out = {}
    for cid, ms in by.items():
        pts = 0.0
        for m in ms:
            p = ch.mp(m, cid)
            pts += p / 2 if m["round"] in HALF else p
        main = [m for m in ms if m["round"] in ch.MAIN_ROUNDS]
        stage = [m for m in main if m["round"] in ("LP", "GS")]
        comp_stage = stage[0]["comp"] if stage else None
        if comp_stage == "UCL": pts += 6 if new else 4
        if comp_stage and new:
            t = tables.get((comp_stage, "LP"), [])
            if cid in t: pts += ch.POS_BONUS(comp_stage, t.index(cid) + 1)
        elif comp_stage:
            for (comp, g), t in tables.items():
                if comp == comp_stage and g != "LP" and cid in t:
                    pos = t.index(cid) + 1
                    if comp == "UEL": pts += {1: 4, 2: 2}.get(pos, 0)
                    if comp == "UECL": pts += {1: 2, 2: 1}.get(pos, 0)
        ko = [m for m in main if m["round"] in ("R16", "QF", "SF", "F")]
        for comp in {m["comp"] for m in ko}:
            for rnd in ("R16", "QF", "SF", "F"):
                if any(m["round"] == rnd and m["comp"] == comp for m in ko):
                    pts += ch.KO_BONUS_NEW[comp] if new else ch.OLD_BONUS[comp][rnd]
        # turnering = den klubben sluttede i (hovedturnering, ellers sidste kvalifikation)
        last = max(ms, key=lambda m: (m["round"] in ch.MAIN_ROUNDS, ch.MAIN_ROUNDS.index(m["round"]) if m["round"] in ch.MAIN_ROUNDS else ch.QROUNDS.index(m["round"]) if m["round"] in ch.QROUNDS else -1, -RANK[m["comp"]]))
        out[cid] = {"points": round(pts, 3), "competition": (comp_stage or last["comp"]) if main else last["comp"], "mainStage": bool(main)}
    return out

def main():
    hist = json.load(open(ch.P("data", "history.json"), encoding="utf-8"))["seasons"]
    res, bad = {}, []
    for s in ["2022–23", "2023–24", "2024–25", "2025–26"]:
        key = s.replace("–", "/")
        clubs = season_clubs(s)
        res[key] = clubs
        official = {a["code"]: a["seasons"][key] for a in hist[key]["associations"]}
        agg = defaultdict(list)
        for cid, c in clubs.items(): agg[cid.split(":")[0]].append(c["points"])
        ok = 0
        for code, v in official.items():
            ps = agg.get(code, [])
            calc = math.floor(sum(ps) / len(ps) * 1000) / 1000 if ps else 0
            if abs(calc - v) < 0.0015: ok += 1
            else: bad.append((key, code, v, calc, len(ps)))
        print(key, f"{ok}/{len(official)} lande matcher")
    for b in bad[:40]: print("  afvig", b)
    json.dump({"source": "Beregnet ud fra kampdata på en.wikipedia.org (CC BY-SA 4.0)", "seasons": res},
              open(ch.P("data", "season-clubs.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))

if __name__ == "__main__": main()
