"""Fælles funktioner til bookmakerodds: margin-rensning, konsensus og navnematch.

Kun afledte sandsynligheder gemmes i repoet (data/odds-consensus.json). Rå odds fra
The Odds API må ikke videredistribueres som datafil, så de ligger kun i .cache/.
"""
import re, statistics, unicodedata, datetime

def devig(prices):
    """Decimalodds [1, X, 2] -> sandsynligheder uden bookmakerens margin (proportional metode)."""
    inv = [1 / p for p in prices]
    s = sum(inv)
    return [x / s for x in inv]

def consensus(event):
    """Median på tværs af bookmakere af margin-rensede 1X2-sandsynligheder for én kamp."""
    home, away = event["home_team"], event["away_team"]
    rows = []
    for bk in event.get("bookmakers", []):
        for mk in bk.get("markets", []):
            if mk.get("key") != "h2h": continue
            price = {o["name"]: o["price"] for o in mk.get("outcomes", [])}
            if home in price and away in price and "Draw" in price and min(price[home], price["Draw"], price[away]) > 1:
                rows.append(devig([price[home], price["Draw"], price[away]]))
    if not rows: return None
    med = [statistics.median(r[i] for r in rows) for i in range(3)]
    s = sum(med)
    return {"probs": [round(x / s, 3) for x in med], "books": len(rows)}

STOP = {"fc", "cf", "sc", "ac", "afc", "fk", "sk", "if", "bk", "club", "cd", "sv", "as", "ss", "us", "rc",
        "ud", "sd", "fcsb", "nk", "hnk", "gnk", "ofk", "pfc", "kv", "krc", "rsc", "vfb", "vfl", "tsg", "bv",
        "de", "the", "and", "1", "1.", "calcio", "football", "futbol", "kf", "ks", "mfk", "jk", "ik", "aik"}

def norm(name):
    s = name.lower()
    for k, v in {"ø": "o", "æ": "ae", "ß": "ss", "đ": "d", "ł": "l", "ı": "i", "&": " and "}.items():
        s = s.replace(k, v)
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    toks = [t for t in re.split(r"[^a-z0-9]+", s) if t and t not in STOP]
    return toks

def similar(a, b):
    """0..1: hvor godt to holdnavne ligner hinanden (token-overlap, præfiks tæller med)."""
    ta, tb = norm(a), norm(b)
    if not ta or not tb: return 0.0
    if "".join(ta) == "".join(tb): return 1.0
    hit = 0
    for x in ta:
        if any(x == y or (len(x) >= 4 and len(y) >= 4 and (x.startswith(y) or y.startswith(x))) for y in tb):
            hit += 1
    return hit / min(len(ta), len(tb)) * (0.85 if len(ta) != len(tb) else 1.0)

def match_events(matches, events, aliases=None, max_days=1):
    """Finder kamp-id for hvert odds-event. matches: [{id, date, home, away}] med Wikipedia-navne.
    aliases: {"Odds API-navn": "Wikipedia-navn"}. Returnerer {match_id: event}."""
    aliases = aliases or {}
    out = {}
    for ev in events:
        try:
            d = datetime.date.fromisoformat(ev["commence_time"][:10])
        except (KeyError, ValueError):
            continue
        h, a = aliases.get(ev["home_team"], ev["home_team"]), aliases.get(ev["away_team"], ev["away_team"])
        best, score = None, 0.0
        for m in matches:
            if not m.get("date"): continue
            if abs((datetime.date.fromisoformat(m["date"]) - d).days) > max_days: continue
            sc = min(similar(h, m["home"]), similar(a, m["away"]))
            if sc > score: best, score = m, sc
        if best and score >= 0.5 and best["id"] not in out:
            out[best["id"]] = ev
    return out
