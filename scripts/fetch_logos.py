"""Henter klublogoer fra API-Football (api-sports.io) og gemmer dem i data/logos/.

Kører i GitHub Actions med secret API_FOOTBALL_KEY (gratis plan: 100 kald/dag).
Holdlister pr. land caches i data/api-teams/<ASSOC>.json, så API'et kun kaldes for
lande uden cache (eller dem i env ONLY, fx ONLY=DEN,GRE; ONLY=none = brug kun cache).
Logo-billederne (media.api-sports.io) tæller ikke i kvoten.

Logoerne vises kun redaktionelt til identifikation af klubberne (ikke ved odds eller
affiliate-indhold); klubberne ejer deres logoer. Se metodesidens afsnit om varemærker.

Output:
  data/logos/<slug>.png      ét billede pr. klub
  data/logo-map.json         {clubs: {clubId: {apiId, apiName, score, file}}, unmatched: [...]}
Manuelle rettelser: data/logo-overrides.json  {clubId: apiTeamId | "API-navn" | null}
"""
import difflib
import hashlib
import json
import os
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
LOGOS = DATA / "logos"
CACHE = DATA / "api-teams"
API = "https://v3.football.api-sports.io"
MEDIA = "https://media.api-sports.io/football/teams/{id}.png"
MIN_SCORE = 0.72
PLACEHOLDER_MD5 = "68ac0d5773da5ee81444ade70d89533d"
NEAR = 0.08  # blandt kandidater tæt på bedste score vælges laveste id (hovedholdet)

COUNTRY_ALIASES = {
    "Czechia": "Czech-Republic",
    "Republic of Ireland": "Ireland",
    "Bosnia and Herzegovina": "Bosnia",
    "Faroe Islands": "Faroe-Islands",
    "North Macedonia": "Macedonia",
    "Northern Ireland": "Northern-Ireland",
    "San Marino": "San-Marino",
}

STOP = {"fc", "afc", "cf", "sc", "sk", "fk", "nk", "ac", "as", "if", "bk", "ik", "ff", "kf",
        "cd", "ud", "sd", "rc", "rcd", "sv", "vfl", "vfb", "tsg", "ssc", "us", "osc", "ogc",
        "pfc", "hnk", "gnk", "ks", "mfk", "ofk", "club", "de", "the", "and",
        "calcio", "football", "futebol", "clube"}
# Reserve-, ungdoms- og kvindehold i API'et
NOT_FIRST_TEAM = re.compile(r"(\s(w|ii|iii|2|b|u\d{2}|res\.?|reserves|women|youth)$|akad[eē]mija$)", re.I)


def slug(club_id: str) -> str:
    s = unicodedata.normalize("NFKD", club_id).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def norm(name: str) -> str:
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    s = s.replace("&", " ").replace(".", " ").replace("-", " ").replace("'", "").replace("/", " ")
    words = [w for w in re.split(r"\s+", s) if w and w not in STOP]
    return " ".join(words) or s.strip()


def score(a: str, b: str) -> float:
    na, nb = norm(a), norm(b)
    if not na or not nb:
        return 0.0
    if na == nb:
        return 1.0
    r = difflib.SequenceMatcher(None, na, nb).ratio()
    ta, tb = set(na.split()), set(nb.split())
    if ta and tb and (ta <= tb or tb <= ta):
        r = max(r, 0.8 + 0.15 * r)
    if na.split()[0] == nb.split()[0]:
        r = min(1.0, r + 0.05)
    return r


def api_get(path: str, params: dict, key: str) -> dict:
    url = f"{API}/{path}?{urllib.parse.urlencode(params)}"
    req = urllib.request.Request(url, headers={"x-apisports-key": key})
    with urllib.request.urlopen(req, timeout=30) as resp:
        body = json.load(resp)
    if body.get("errors"):
        raise RuntimeError(f"{path} {params}: {body['errors']}")
    time.sleep(6.5)  # gratis plan: max 10 kald/minut
    return body


def load_clubs():
    clubs = {}
    site = json.loads((DATA / "site-data.json").read_text())
    for c in site["clubs"]:
        clubs[c["id"]] = (c["name"], c["association"])
    ranking = json.loads((DATA / "club-ranking.json").read_text())
    for c in ranking["clubs"]:
        clubs.setdefault(c["id"], (c["name"], c["association"]))
    names = {a["code"]: a["nameEn"] for a in site["associations"]}
    return clubs, names


def pick(name: str, teams: list):
    first = [t for t in teams if not NOT_FIRST_TEAM.search(t["name"].strip())] or teams
    scored = sorted(((score(name, t["name"]), t) for t in first), key=lambda x: -x[0])
    if not scored:
        return None, 0.0
    best = scored[0][0]
    near = [t for s, t in scored if s >= best - NEAR]
    return min(near, key=lambda t: t["id"]), best


def main() -> int:
    key = (os.environ.get("API_FOOTBALL_KEY") or "").strip()
    only = os.environ.get("ONLY", "").strip()
    only_set = None if not only else set() if only == "none" else set(only.split(","))
    clubs, country_names = load_clubs()
    overrides_path = DATA / "logo-overrides.json"
    overrides = json.loads(overrides_path.read_text()) if overrides_path.exists() else {}
    map_path = DATA / "logo-map.json"
    old = json.loads(map_path.read_text()) if map_path.exists() else {"clubs": {}}
    CACHE.mkdir(parents=True, exist_ok=True)

    assocs = sorted({a for _n, a in clubs.values()})
    need = [a for a in assocs if (only_set is None and not (CACHE / f"{a}.json").exists())
            or (only_set is not None and a in only_set)]
    api_countries = None
    if need:
        if not key:
            print("API_FOOTBALL_KEY mangler", file=sys.stderr)
            return 1
        api_countries = {c["name"] for c in api_get("countries", {}, key)["response"]}
    teams_by_assoc = {}
    for assoc in assocs:
        cache = CACHE / f"{assoc}.json"
        if assoc in need:
            en = country_names.get(assoc, assoc)
            country = COUNTRY_ALIASES.get(en, en.replace(" ", "-"))
            if country not in api_countries:
                print(f"! ukendt land i API: {assoc} {en} -> {country}")
                continue
            resp = api_get("teams", {"country": country}, key)["response"]
            teams = [{"id": r["team"]["id"], "name": r["team"]["name"]} for r in resp if not r["team"].get("national")]
            cache.write_text(json.dumps(teams, ensure_ascii=False, indent=0))
            print(f"{assoc}: {len(teams)} hold (hentet)")
        if cache.exists():
            teams_by_assoc[assoc] = json.loads(cache.read_text())

    LOGOS.mkdir(parents=True, exist_ok=True)
    result, unmatched = {}, []
    for cid, (name, assoc) in sorted(clubs.items()):
        if assoc not in teams_by_assoc:
            if cid in old.get("clubs", {}):
                result[cid] = old["clubs"][cid]
            continue
        teams = teams_by_assoc[assoc]
        ov = overrides.get(cid, "__none__")
        if ov is None:
            continue
        if isinstance(ov, int):
            best, s = next((t for t in teams if t["id"] == ov), {"id": ov, "name": "(override)"}), 1.0
        elif isinstance(ov, str) and ov != "__none__":
            hits = [t for t in teams if norm(t["name"]) == norm(ov)] or [t for t in teams if norm(ov) in norm(t["name"])]
            best, s = (min(hits, key=lambda t: t["id"]), 1.0) if hits else (None, 0.0)
        else:
            best, s = pick(name, teams)
        if best is None or s < MIN_SCORE:
            unmatched.append({"id": cid, "best": best and best["name"], "score": round(s, 2)})
            continue
        file = f"{slug(cid)}.png"
        target = LOGOS / file
        prev = old.get("clubs", {}).get(cid)
        if not target.exists() or not prev or prev.get("apiId") != best["id"]:
            urllib.request.urlretrieve(MEDIA.format(id=best["id"]), target)
        result[cid] = {"apiId": best["id"], "apiName": best["name"], "score": round(s, 2), "file": file}

    # API'ets "image not available"-pladsholder: vis hellere initialer
    for cid in list(result):
        f = LOGOS / result[cid]["file"]
        if f.exists() and hashlib.md5(f.read_bytes()).hexdigest() == PLACEHOLDER_MD5:
            unmatched.append({"id": cid, "best": result.pop(cid)["apiName"], "score": "placeholder"})
    # Fjern billeder for klubber, der ikke længere har et match
    keep = {v["file"] for v in result.values()}
    for f in LOGOS.glob("*.png"):
        if f.name not in keep:
            f.unlink()
    map_path.write_text(json.dumps({"source": "API-Football (api-sports.io), logos for identification only",
                                    "clubs": result, "unmatched": unmatched}, ensure_ascii=False, indent=1))
    print(f"matchet {len(result)}, umatchet {len(unmatched)}")
    for u in unmatched:
        print("  ?", u)
    for k, v in result.items():
        if norm(k.split(":", 1)[1]) != norm(v["apiName"]):
            print(f"  tjek: {k} -> {v['apiName']} ({v['apiId']}, {v['score']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
