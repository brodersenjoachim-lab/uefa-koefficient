"""Live-stillinger på kampaftener fra API-Football (api-sports.io), free plan.

Kører som ét langt GitHub Actions-job. Kalder kun API'et mens en af dagens kampe i
data/site-data.json (leaguePhase) er i gang: fra 5 min før kickoff til slutfløjt.
Ét kald pr. runde: fixtures?date=<dag> (alle kampe den dag), filtreret på UEFA-turneringerne.
Hold oversættes til vores klub-id'er via data/logo-map.json (apiId).

Skriver data/live.json:
  {"date", "updatedAt", "source", "callsLeft", "matches": {matchId: {status, elapsed, homeGoals, awayGoals}}}
status: NS (ikke startet), LIVE (1H/2H/ET/P), HT, FT (slut, også AET/PEN).

Miljø: API_FOOTBALL_KEY, INTERVAL (sek., standard 180), DATE (standard i dag, dansk tid),
ONCE=1 (ét kald og stop, til test), PUSH_CMD (kommando der committer+pusher efter hver ændring).
"""
import datetime as dt
import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from zoneinfo import ZoneInfo

DATA = Path(__file__).resolve().parent.parent / "data"
API = "https://v3.football.api-sports.io"
LEAGUES = {2: "UCL", 3: "UEL", 848: "UECL"}
CPH = ZoneInfo("Europe/Copenhagen")
LIVE = {"1H", "2H", "ET", "P", "LIVE", "BT"}
DONE = {"FT", "AET", "PEN"}
BEFORE = dt.timedelta(minutes=5)
MAX_LEN = dt.timedelta(minutes=150)  # sikkerhedsgrænse hvis en kamp aldrig melder FT


def now() -> dt.datetime:
    return dt.datetime.now(CPH)


def api_date(day: str, key: str) -> tuple[list, int | None]:
    req = urllib.request.Request(f"{API}/fixtures?date={day}&timezone=Europe/Copenhagen",
                                 headers={"x-apisports-key": key})
    with urllib.request.urlopen(req, timeout=30) as r:
        left = r.headers.get("x-ratelimit-requests-remaining")
        body = json.load(r)
    if body.get("errors"):
        print("API-fejl:", body["errors"], flush=True)
    return body.get("response") or [], int(left) if left and left.isdigit() else None


def main() -> int:
    key = os.environ["API_FOOTBALL_KEY"].strip()
    interval = int(os.environ.get("INTERVAL") or 180)
    day = os.environ.get("DATE") or now().date().isoformat()
    once = os.environ.get("ONCE") == "1"
    push = os.environ.get("PUSH_CMD")

    site = json.loads((DATA / "site-data.json").read_text())
    tonight = [m for m in site["leaguePhase"] if m.get("date") == day]
    until = os.environ.get("UNTIL")  # fx "20:55": jobbet stopper her (GitHub-job max 6 t), næste job tager over
    stop_at = dt.datetime.fromisoformat(f"{day}T{until}").replace(tzinfo=CPH) if until else None
    probe = os.environ.get("PROBE")  # fx "18:40": ét kald der henter de rigtige kickoff-tider
    if not tonight:
        print(f"Ingen ligafasekampe {day}; stopper.")
        return 0
    by_pair = {(m["home"], m["away"]): m for m in tonight}
    logo_map = json.loads((DATA / "logo-map.json").read_text())["clubs"]
    # Kun aftenens klubber: undgår dubletter (omdøbte klubber deler API-id).
    api_to_club = {logo_map[c]["apiId"]: c for m in tonight for c in (m["home"], m["away"]) if c in logo_map}
    by_home = {m["home"]: m for m in tonight}
    by_away = {m["away"]: m for m in tonight}
    kick = {m["id"]: dt.datetime.fromisoformat(f"{day}T{m.get('time') or '18:45'}").replace(tzinfo=CPH) for m in tonight}

    out_path = DATA / "live.json"
    state = {m["id"]: {"status": "NS", "elapsed": None, "homeGoals": None, "awayGoals": None} for m in tonight}
    calls_left = None
    last_written = None

    def write():
        nonlocal last_written
        doc = {"date": day, "updatedAt": now().astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
               "source": "API-Football", "callsLeft": calls_left, "matches": state}
        body = json.dumps({k: v for k, v in doc.items() if k != "updatedAt"} | {"matches": state}, sort_keys=True)
        if body == last_written:
            return
        last_written = body
        if out_path.exists():  # bevar den anden kampbloks kampe fra samme dag
            try:
                old = json.loads(out_path.read_text())
                if old.get("date") == day:
                    doc["matches"] = {**old.get("matches", {}), **state}
            except ValueError:
                pass
        out_path.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n")
        if push:
            subprocess.run(push, shell=True, check=False)

    if probe and not once:
        p_at = dt.datetime.fromisoformat(f"{day}T{probe}").replace(tzinfo=CPH)
        if now() < p_at and min(kick.values()) - BEFORE > p_at:
            write()
            print(f"Venter på kontrolkald {p_at:%H:%M}", flush=True)
            time.sleep((p_at - now()).total_seconds())
            kick_from_api = True
        else:
            kick_from_api = False
    else:
        kick_from_api = once

    while True:
        t = now()
        if stop_at and t >= stop_at:
            print("Tidsgrænse for dette job; næste job tager over.", flush=True)
            write()
            return 0
        pending = [i for i, s in state.items() if s["status"] not in DONE and t < kick[i] + MAX_LEN]
        if not pending:
            print("Alle dagens kampe er slut.", flush=True)
            write()
            return 0
        active = [i for i in pending if t >= kick[i] - BEFORE]
        if active or once or kick_from_api:
            kick_from_api = False
            try:
                fixtures, calls_left = api_date(day, key)
            except Exception as e:  # netværk o.l.: prøv igen næste runde
                print("Kald fejlede:", e, flush=True)
                fixtures = []
            seen = 0
            for f in fixtures:
                if f["league"]["id"] not in LEAGUES:
                    continue
                pair = (api_to_club.get(f["teams"]["home"]["id"]), api_to_club.get(f["teams"]["away"]["id"]))
                # Begge hold, ellers ét kendt hold (API-Football kan have et andet id for modstanderen).
                m = by_pair.get(pair) or by_home.get(pair[0]) or by_away.get(pair[1])
                if not m:
                    print("Ukendt kamp:", f["teams"]["home"]["name"], "-", f["teams"]["away"]["name"], pair, flush=True)
                    continue
                seen += 1
                ko = dt.datetime.fromisoformat(f["fixture"]["date"]).astimezone(CPH)
                if ko != kick[m["id"]]:
                    print(f"Kickoff {m['id']}: {kick[m['id']]:%H:%M} -> {ko:%H:%M}", flush=True)
                    kick[m["id"]] = ko
                short = f["fixture"]["status"]["short"]
                status = "HT" if short == "HT" else "FT" if short in DONE else "LIVE" if short in LIVE else "NS"
                if short in {"PST", "CANC", "ABD", "SUSP", "INT"}:
                    status = short
                g = f.get("goals") or {}
                state[m["id"]] = {"status": status, "elapsed": f["fixture"]["status"].get("elapsed"),
                                  "time": f"{ko:%H:%M}",
                                  "homeGoals": g.get("home"), "awayGoals": g.get("away")}
            live = sum(s["status"] in ("LIVE", "HT") for s in state.values())
            print(f"{t:%H:%M:%S} kampe fundet {seen}/{len(tonight)}, i gang {live}, kald tilbage {calls_left}", flush=True)
            write()
            if once or not active:
                if not once:
                    continue
                print(json.dumps(state, indent=1))
                return 0
            if calls_left is not None and calls_left <= 2:
                print("Kvoten er næsten brugt; stopper.", flush=True)
                return 0
            time.sleep(interval)
        else:
            nxt = min(kick[i] - BEFORE for i in pending)
            wait = max(10, min(600, (nxt - t).total_seconds()))
            print(f"{t:%H:%M} venter til {nxt:%H:%M}", flush=True)
            write()
            time.sleep(wait)


if __name__ == "__main__":
    sys.exit(main())
