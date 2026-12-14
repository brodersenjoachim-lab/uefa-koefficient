"""Henter wikitext for en Wikipedia-side, som den så ud på et givet tidspunkt.
Brug: python3 -I wiki_revision.py "<titel>" <ISO-tidspunkt> <output>"""
import json, sys, time, urllib.parse, urllib.request
title, ts, out = sys.argv[1], sys.argv[2], sys.argv[3]
url = "https://en.wikipedia.org/w/api.php?" + urllib.parse.urlencode({
    "action": "query", "prop": "revisions", "titles": title, "rvlimit": 1, "rvstart": ts, "rvdir": "older",
    "rvprop": "ids|timestamp|content", "rvslots": "main", "format": "json", "formatversion": 2})
req = urllib.request.Request(url, headers={"User-Agent": "uefa-koefficient-bot/0.1 (open data pipeline; python-urllib)"})
d = None
for attempt in range(5):
    try:
        d = json.load(urllib.request.urlopen(req, timeout=30)); break
    except Exception as e:
        wait = 15 * (attempt + 1)
        print(f"retry om {wait}s:", e, file=sys.stderr); time.sleep(wait)
if d is None:
    sys.exit(f"{title}@{ts}: kunne ikke hentes")
rev = d["query"]["pages"][0]["revisions"][0]
open(out, "w", encoding="utf-8").write(rev["slots"]["main"]["content"])
print(title, ts, "-> revision", rev["revid"], rev["timestamp"])
