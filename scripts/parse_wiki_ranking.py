"""Parser Wikipedia-tabellen 'Current ranking' (UEFA coefficient) til JSON.
Brug: python3 -I parse_wiki_ranking.py <wikitext-fil> <output.json>
Kilde: https://en.wikipedia.org/wiki/UEFA_coefficient (CC BY-SA 4.0)"""
import json, re, sys

src, out = sys.argv[1], sys.argv[2]
text = open(src, encoding="utf-8").read()
m = re.search(r"As of ([^,]+), the coefficients", text)
as_of = m.group(1) if m else None
table = text[text.index('{| class="wikitable sortable"'):]
table = table[: table.index("\n|}")]
header_seasons = re.findall(r"^!(\d{4}–\d{2})$", table, re.M)
rows = re.split(r"\n\|-[^\n]*\n", table)[2:]
num = re.compile(r"^\|\s*(?:'''|)?(-?\d+\.\d{3})")
result = []
for r in rows:
    lines = [l for l in r.split("\n") if l.startswith("|")]
    rk = re.match(r"^\|(\d+)\s*\|\|\s*(\d+)", lines[0])
    flag = re.search(r"\{\{flagicon\|([A-Z]{3})\}\}\s*\[\[[^|\]]*\|?([^\]]+)\]\]", r)
    vals = []
    for l in lines:
        mm = re.match(r"^\|\s*(?:''')?(\d+\.\d{3})", l)
        if mm:
            vals.append(float(mm.group(1)))
    teams = re.search(r"\|\s*(\d+)/(\d+)", r)
    if not (rk and flag and len(vals) >= 6):
        print("SKIP", lines[:3], file=sys.stderr)
        continue
    result.append({
        "rank": int(rk.group(1)),
        "previousRank": int(rk.group(2)),
        "code": flag.group(1),
        "name": flag.group(2).replace("&nbsp;", " "),
        "seasons": dict(zip(header_seasons, vals[:5])),
        "total": vals[5],
        "teamsActive": int(teams.group(1)) if teams else None,
        "teamsTotal": int(teams.group(2)) if teams else None,
    })
json.dump({"source": "https://en.wikipedia.org/wiki/UEFA_coefficient", "license": "CC BY-SA 4.0",
           "asOf": as_of, "associations": result}, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(len(result), "lande, pr.", as_of)
