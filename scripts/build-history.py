"""Bygger data/history.json: slutstilling for afsluttede sæsoner + "næste sæson"-udgangspunkt.
Sæsonværdier pr. land samles fra arkiverede Wikipedia-versioner (data/history/ranking-YYYY.json)
og den aktuelle tabel. Brug: python3 -I scripts/build-history.py"""
import json, os, glob
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = lambda *p: os.path.join(root, *p)
vals, names = {}, {}
files = sorted(glob.glob(P("data", "history", "ranking-*.json"))) + [P("data", "ranking-wikipedia.json")]
for f in files:  # nyere filer overskriver ældre
    for a in json.load(open(f, encoding="utf-8"))["associations"]:
        names[a["code"]] = a["name"]
        for k, v in a["seasons"].items():
            vals.setdefault(a["code"], {})[k.replace("–", "/")] = v
cur = json.load(open(P("data", "ranking-wikipedia.json"), encoding="utf-8"))
current_season = max(k.replace("–", "/") for k in cur["associations"][0]["seasons"])
all_seasons = sorted({k for v in vals.values() for k in v})
def ranking(window, current_codes=None):
    rows = []
    for code, sv in vals.items():
        if current_codes is not None and code not in current_codes: continue
        if not any(k in sv for k in window): continue
        seasons = {k: sv.get(k, 0.0) for k in window}
        rows.append({"code": code, "name": names[code], "seasons": seasons, "total": round(sum(seasons.values()), 3)})
    rows.sort(key=lambda r: [-r["total"]] + [-r["seasons"][k] for k in reversed(window)])
    for i, r in enumerate(rows): r["rank"] = i + 1
    return rows
out = {"source": "UEFA via Wikipedia (archived revisions, CC BY-SA 4.0)", "currentSeason": current_season, "seasons": {}}
done = [s for s in all_seasons if s < current_season]
for i, s in enumerate(done):
    window = all_seasons[all_seasons.index(s) - 4: all_seasons.index(s) + 1] if all_seasons.index(s) >= 4 else None
    if not window: continue
    out["seasons"][s] = {"type": "final", "window": window, "associations": ranking(window)}
# Næste sæson: de fire seneste sæsoner (inkl. den igangværende) + 0 for den nye
nxt_y = int(current_season[:4]) + 1
nxt = f"{nxt_y}/{str(nxt_y + 1)[2:]}"
window = all_seasons[-4:] + [nxt]
codes = {a["code"] for a in cur["associations"]}
for code in codes: vals[code].setdefault(nxt, 0.0)
out["seasons"][nxt] = {"type": "next", "window": window, "associations": ranking(window, codes),
    "note": "Udgangspunkt for næste sæson: den ældste sæson falder ud, den igangværende tæller med sin nuværende værdi."}
json.dump(out, open(P("data", "history.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("history.json:", list(out["seasons"]))
