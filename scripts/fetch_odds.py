"""Henter 1X2-odds fra The Odds API og gemmer konsensus-sandsynligheder.

Brug: ODDS_API_KEY=... python3 -I scripts/fetch_odds.py
Uden nøgle gør scriptet ingenting (sitet bruger så reservemodellen).

Pris: 1 credit pr. turnering pr. kald (marked h2h x region eu). Gratisplanen har 500 credits/md,
så scriptet springer over, hvis seneste hentning er nyere end ODDS_MIN_HOURS (standard 12 timer, ca. 240 credits/md).
Rå svar gemmes kun i .cache/odds/ (må ikke videredistribueres). I repoet ligger kun afledte
sandsynligheder: data/odds-consensus.json.
"""
import json, os, sys, time, datetime, urllib.request, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from odds_lib import consensus

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = lambda *p: os.path.join(root, *p)
SPORTS = {
    "UCL": ["soccer_uefa_champs_league", "soccer_uefa_champs_league_qualification"],
    "UEL": ["soccer_uefa_europa_league"],
    "UECL": ["soccer_uefa_europa_conference_league"],
}
OUT = P("data", "odds-consensus.json")
CACHE = P(".cache", "odds")

def main():
    key = os.environ.get("ODDS_API_KEY", "").strip()
    if not key:
        print("fetch_odds: ingen ODDS_API_KEY, springer over"); return
    min_hours = float(os.environ.get("ODDS_MIN_HOURS", "12"))
    old = json.load(open(OUT, encoding="utf-8")) if os.path.exists(OUT) else {"events": []}
    if old.get("fetchedAt") and not os.environ.get("ODDS_FORCE"):
        age = datetime.datetime.now(datetime.timezone.utc) - datetime.datetime.fromisoformat(old["fetchedAt"].replace("Z", "+00:00"))
        if age.total_seconds() < min_hours * 3600:
            print(f"fetch_odds: seneste hentning er {age.total_seconds()/3600:.1f} t gammel, springer over"); return
    os.makedirs(CACHE, exist_ok=True)
    started_before = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    events, remaining = [], None
    for comp, keys in SPORTS.items():
        for sk in keys:
            q = urllib.parse.urlencode({"apiKey": key, "regions": "eu", "markets": "h2h", "oddsFormat": "decimal"})
            req = urllib.request.Request(f"https://api.the-odds-api.com/v4/sports/{sk}/odds?{q}", headers={"User-Agent": "coefficient-index"})
            try:
                with urllib.request.urlopen(req, timeout=30) as r:
                    data = json.load(r)
                    remaining = r.headers.get("x-requests-remaining", remaining)
            except urllib.error.HTTPError as e:
                # 404/422 = turneringen er ikke i sæson lige nu
                print(f"fetch_odds: {sk}: HTTP {e.code}"); continue
            json.dump(data, open(os.path.join(CACHE, sk + ".json"), "w"), ensure_ascii=False)
            for ev in data:
                # Kampe, der er sparket i gang, har live-odds. Dem bruger vi ikke:
                # prognosen skal kun bygge på odds fra før kampstart.
                if ev["commence_time"] <= started_before:
                    continue
                c = consensus(ev)
                if c:
                    events.append({"competition": comp, "sportKey": sk, "commence": ev["commence_time"],
                                   "home": ev["home_team"], "away": ev["away_team"], **c})
            time.sleep(1)
    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    # Behold kampe fra sidste hentning, som ikke kom med nu: kommende kampe og kampe, der er
    # i gang (deres odds er fra før kampstart). Kampe ældre end 2 døgn droppes.
    keep_from = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=2)).strftime("%Y-%m-%dT%H:%M:%SZ")
    seen = {(e["home"], e["away"], e["commence"][:10]) for e in events}
    for e in old.get("events", []):
        if (e["home"], e["away"], e["commence"][:10]) not in seen and e["commence"] > keep_from:
            events.append(e)
    out = {"source": "The Odds API (region eu, h2h): median af margin-rensede bookmakersandsynligheder",
           "fetchedAt": now, "creditsRemaining": remaining, "events": sorted(events, key=lambda e: e["commence"])}
    json.dump(out, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"fetch_odds: {len(events)} kampe med odds, credits tilbage: {remaining}")

if __name__ == "__main__":
    main()
