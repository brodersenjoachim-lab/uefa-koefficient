"""Henter wikitext for alle Wikipedia-sider om UCL/UEL/UECL for de givne sæsoner (til klubkoefficient).
Brug: python3 -I scripts/fetch_history_pages.py data/raw-history 2022–23 2023–24 ...
Kilde: en.wikipedia.org (CC BY-SA 4.0)."""
import json, os, sys, time, urllib.parse, urllib.request
out_dir, args = sys.argv[1], sys.argv[2:]
seasons = [a for a in args if not a.startswith("T:")]
extra = [a[2:].replace("_", " ") for a in args if a.startswith("T:")]
UA = {"User-Agent": "uefa-koefficient-bot/0.1 (open data pipeline; python-urllib)"}
def api(params):
    url = "https://en.wikipedia.org/w/api.php?" + urllib.parse.urlencode({**params, "format": "json", "formatversion": 2})
    for a in range(6):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30))
        except Exception as e:
            print("retry", a, e, file=sys.stderr); time.sleep(15 * (a + 1))
    raise SystemExit("kunne ikke hente " + url)
os.makedirs(out_dir, exist_ok=True)
index = {}
for y in seasons:
    for comp in ["UEFA Champions League", "UEFA Europa League", "UEFA Europa Conference League", "UEFA Conference League"]:
        res = api({"action": "query", "list": "prefixsearch", "pssearch": f"{y} {comp}", "pslimit": 30})
        titles = [p["title"] for p in res["query"]["prefixsearch"] if p["title"].startswith(f"{y} {comp}")]
        time.sleep(2)
        for t in titles:
            fn = t.replace(" ", "_").replace("/", "-") + ".txt"
            if os.path.exists(os.path.join(out_dir, fn)): index[t] = fn; continue
            d = api({"action": "parse", "page": t, "prop": "wikitext", "redirects": 1})
            if "parse" not in d: continue
            open(os.path.join(out_dir, fn), "w", encoding="utf-8").write(d["parse"]["wikitext"])
            index[t] = fn; print(t, len(d["parse"]["wikitext"])); time.sleep(3)
for t in extra:
    fn = t.replace(" ", "_").replace("/", "-") + ".txt"
    if os.path.exists(os.path.join(out_dir, fn)): continue
    d = api({"action": "parse", "page": t, "prop": "wikitext", "redirects": 1})
    if "parse" in d:
        open(os.path.join(out_dir, fn), "w", encoding="utf-8").write(d["parse"]["wikitext"]); print(t); time.sleep(3)
old = json.load(open(os.path.join(out_dir, "index.json"))) if os.path.exists(os.path.join(out_dir, "index.json")) else {}
index = {**old, **index}
json.dump(index, open(os.path.join(out_dir, "index.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
