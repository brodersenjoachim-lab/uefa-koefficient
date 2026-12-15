"""Henter klublogoer fra API-Football (api-sports.io) og gemmer dem i data/logos/.

Kører i GitHub Actions med secret API_FOOTBALL_KEY (gratis plan: 100 kald/dag).
Bruger ét kald til /countries og ét kald pr. land til /teams?country=..., så hele
kørslen holder sig under ~60 kald. Logo-billederne (media.api-sports.io) tæller ikke
i kvoten.

Logoerne vises kun redaktionelt til identifikation af klubberne (ikke ved odds eller
affiliate-indhold); klubberne ejer deres logoer. Se metodesidens afsnit om varemærker.

Output:
  data/logos/<slug>.png      ét billede pr. klub
  data/logo-map.json         {clubId: {apiId, apiName, score, file}} + "unmatched"
Manuelle rettelser: data/logo-overrides.json  {clubId: apiTeamId | null}
"""
import difflib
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
API = "https://v3.football.api-sports.io"
MEDIA = "https://media.api-sports.io/football/teams/{id}.png"
MIN_SCORE = 0.72

# Vores engelske landenavne -> API-Footballs navne, hvor de afviger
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
        "pfc", "fcsb", "hnk", "gnk", "ks", "mfk", "ofk", "club", "de", "the", "and", "1",
        "calcio", "football", "futebol", "clube", "sporting"}


def slug(club_id: str) -> str:
    s = unicodedata.normalize("NFKD", club_id).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def norm(name: str) -> str:
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    s = s.replace("&", " ").replace(".", " ").replace("-", " ").replace("'", "")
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


def load_clubs() -> dict:
    """clubId -> (name, association code) fra både sæsondata og 5-årsranglisten."""
    clubs = {}
    site = json.loads((DATA / "site-data.json").read_text())
    for c in site["clubs"]:
        clubs[c["id"]] = (c["name"], c["association"])
    ranking = json.loads((DATA / "club-ranking.json").read_text())
    for c in ranking["clubs"]:
        clubs.setdefault(c["id"], (c["name"], c["association"]))
    names = {a["code"]: a["nameEn"] for a in site["associations"]}
    return clubs, names


def main() -> int:
    key = (os.environ.get("API_FOOTBALL_KEY") or "").strip()
    if not key:
        print("API_FOOTBALL_KEY mangler", file=sys.stderr)
        return 1
    clubs, country_names = load_clubs()
    overrides_path = DATA / "logo-overrides.json"
    overrides = json.loads(overrides_path.read_text()) if overrides_path.exists() else {}
    map_path = DATA / "logo-map.json"
    old = json.loads(map_path.read_text()) if map_path.exists() else {"clubs": {}}

    api_countries = {c["name"] for c in api_get("countries", {}, key)["response"]}
    by_assoc: dict[str, list] = {}
    for _cid, (_n, assoc) in clubs.items():
        by_assoc.setdefault(assoc, [])
    teams_by_assoc = {}
    for assoc in sorted(by_assoc):
        en = country_names.get(assoc, assoc)
        country = COUNTRY_ALIASES.get(en, en.replace(" ", "-"))
        if country not in api_countries:
            print(f"! ukendt land i API: {assoc} {en} -> {country}")
            teams_by_assoc[assoc] = []
            continue
        resp = api_get("teams", {"country": country}, key)["response"]
        teams_by_assoc[assoc] = [r["team"] for r in resp if not r["team"].get("national")]
        print(f"{assoc}: {len(teams_by_assoc[assoc])} hold")

    LOGOS.mkdir(parents=True, exist_ok=True)
    result, unmatched = {}, []
    for cid, (name, assoc) in sorted(clubs.items()):
        teams = teams_by_assoc.get(assoc, [])
        if cid in overrides:
            tid = overrides[cid]
            if tid is None:
                continue
            team = next((t for t in teams if t["id"] == tid), {"id": tid, "name": "(override)"})
            best, best_score = team, 1.0
        else:
            best, best_score = None, 0.0
            for t in teams:
                s = score(name, t["name"])
                if s > best_score:
                    best, best_score = t, s
            if best is None or best_score < MIN_SCORE:
                unmatched.append({"id": cid, "best": best and best["name"], "score": round(best_score, 2)})
                continue
        file = f"{slug(cid)}.png"
        target = LOGOS / file
        prev = old.get("clubs", {}).get(cid)
        if not target.exists() or not prev or prev.get("apiId") != best["id"]:
            urllib.request.urlretrieve(MEDIA.format(id=best["id"]), target)
        result[cid] = {"apiId": best["id"], "apiName": best["name"], "score": round(best_score, 2), "file": file}

    map_path.write_text(json.dumps({"source": "API-Football (api-sports.io), logos for identification only",
                                    "clubs": result, "unmatched": unmatched}, ensure_ascii=False, indent=1))
    print(f"matchet {len(result)}, umatchet {len(unmatched)}")
    for u in unmatched:
        print("  ?", u)
    low = [(k, v["apiName"], v["score"]) for k, v in result.items() if v["score"] < 0.85]
    for k in low:
        print("  lav sikkerhed:", k)
    return 0


if __name__ == "__main__":
    sys.exit(main())
