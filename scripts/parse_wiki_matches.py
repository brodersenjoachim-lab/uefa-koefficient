"""Parser {{#invoke:Football box}}-kampe fra Wikipedia-wikitext til JSON.
Brug: python3 -I parse_wiki_matches.py <output.json> <konkurrence>:<fase>:<fil> [...]
fase: qualifying | main. Kilde: en.wikipedia.org (CC BY-SA 4.0)."""
import json, re, sys

out, specs = sys.argv[1], sys.argv[2:]
box_re = re.compile(r"\{\{#invoke:football box\|main(.*?)\n\}\}", re.S | re.I)
field_re = re.compile(r"^\|\s*([a-z0-9_]+)\s*=(.*)$", re.M)

def team(raw):
    code = re.search(r"\{\{fbaicon\|([A-Z]{3})\}\}", raw)
    name = re.sub(r"\{\{[^}]*\}\}", "", raw)
    link = re.search(r"\[\[(?:[^|\]]*\|)?([^\]]+)\]\]", name)
    name = link.group(1) if link else name
    name = re.sub(r"'''|<[^>]+>", "", name).replace("&nbsp;", " ").strip()
    return name, code.group(1) if code else None

matches, problems = [], []
for spec in specs:
    comp, phase, path = spec.split(":", 2)
    text = open(path, encoding="utf-8").read()
    for i, b in enumerate(box_re.findall(text)):
        f = {k.lower(): v.strip() for k, v in field_re.findall(b)}
        (h, hc), (a, ac) = team(f.get("team1", "")), team(f.get("team2", ""))
        date = re.search(r"Start date\|(\d{4})\|(\d+)\|(\d+)", f.get("date", ""))
        score = f.get("score", "").replace("−", "–").replace("-", "–")
        sm = re.match(r"^(\d+)–(\d+)", score)
        if not (hc and ac):
            problems.append(f"{comp} {path} #{i}: mangler landekode ({h} / {a})")
            continue
        matches.append({
            "competition": comp, "phase": phase,
            "date": "%s-%02d-%02d" % (date.group(1), int(date.group(2)), int(date.group(3))) if date else None,
            "home": h, "homeAssoc": hc, "away": a, "awayAssoc": ac,
            "homeGoals": int(sm.group(1)) if sm else None,
            "awayGoals": int(sm.group(2)) if sm else None,
            "aet": f.get("aet", "").lower() in ("y", "yes"),
            "time": (re.search(r"(\d{1,2}:\d{2})", f.get("time", "")) or [None, None])[1],
        })
json.dump({"source": "en.wikipedia.org", "license": "CC BY-SA 4.0", "matches": matches},
          open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
played = sum(m["homeGoals"] is not None for m in matches)
print(f"{len(matches)} kampe ({played} spillet)")
for p in problems: print("PROBLEM:", p)
