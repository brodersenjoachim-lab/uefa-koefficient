"""Henter wikitext for en Wikipedia-side. Brug: python3 -I wiki_fetch.py "<titel>" <output>"""
import json, sys, time, urllib.parse, urllib.request
title, out = sys.argv[1], sys.argv[2]
url = "https://en.wikipedia.org/w/api.php?" + urllib.parse.urlencode({
    "action": "parse", "page": title, "prop": "wikitext", "format": "json", "formatversion": 2, "redirects": 1})
req = urllib.request.Request(url, headers={"User-Agent": "uefa-koefficient-bot/0.1 (open data pipeline; python-urllib)"})
d = None
for attempt in range(5):
    try:
        d = json.load(urllib.request.urlopen(req, timeout=30)); break
    except Exception as e:
        wait = 15 * (attempt + 1)
        print(f"retry om {wait}s:", e, file=sys.stderr); time.sleep(wait)
if d is None:
    sys.exit(f"{title}: kunne ikke hentes")
if "error" in d:
    sys.exit(f"{title}: {d['error'].get('info')}")
open(out, "w", encoding="utf-8").write(d["parse"]["wikitext"])
print(title, len(d["parse"]["wikitext"]))
