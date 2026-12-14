"""Ligafasestilling for den igangværende sæson, beregnet med UEFA's kriterier
(point, målforskel, mål, udebanemål, sejre, udesejre, modstandernes point/målforskel/mål) som Wikipedias tabel.
Brug: python3 -I scripts/league-tables.py  -> data/league-tables-2026-27.json
complete = alle ligafasekampe i turneringen er spillet (så gælder placeringsbonus)."""
import json, os
from collections import defaultdict
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
M = json.load(open(os.path.join(root, "data", "matches-2026-27.json"), encoding="utf-8"))["matches"]
TOTAL = {"UCL": 144, "UEL": 144, "UECL": 108}
out = {}
for comp, total in TOTAL.items():
    ms = [m for m in M if m["competition"] == comp and m["phase"] == "main"]
    played = [m for m in ms if m["homeGoals"] is not None]
    st = defaultdict(lambda: {"pts": 0, "gd": 0, "gf": 0, "agf": 0, "w": 0, "aw": 0, "opp": []})
    for m in ms:
        h, a = m["homeAssoc"] + ":" + m["home"], m["awayAssoc"] + ":" + m["away"]
        st[h]["opp"].append(a); st[a]["opp"].append(h)
        if m["homeGoals"] is None: continue
        hg, ag = m["homeGoals"], m["awayGoals"]
        for t, g, og, away in ((h, hg, ag, False), (a, ag, hg, True)):
            s = st[t]; s["gd"] += g - og; s["gf"] += g
            if away: s["agf"] += g
            if g > og:
                s["pts"] += 3; s["w"] += 1
                if away: s["aw"] += 1
            elif g == og: s["pts"] += 1
    def key(t):
        s = st[t]; o = s["opp"]
        return (-s["pts"], -s["gd"], -s["gf"], -s["agf"], -s["w"], -s["aw"],
                -sum(st[x]["pts"] for x in o), -sum(st[x]["gd"] for x in o), -sum(st[x]["gf"] for x in o), t)
    order = sorted(st, key=key)
    out[comp] = {"complete": len(played) >= total, "played": len(played), "total": total, "order": order}
json.dump(out, open(os.path.join(root, "data", "league-tables-2026-27.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print({c: (v["played"], v["total"], v["complete"], len(v["order"])) for c, v in out.items()})
