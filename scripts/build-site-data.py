"""Samler data til sitet i én fil: data/site-data.json. Brug: python3 -I scripts/build-site-data.py"""
import json, os
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = lambda *p: os.path.join(root, *p)
R = json.load(open(P("data", "ranking-wikipedia.json"), encoding="utf-8"))
C = json.load(open(P("data", "clubs-2026-27.json"), encoding="utf-8"))["clubs"]
_SN = json.load(open(P("data", "club-short-names.json"), encoding="utf-8"))
SHORT = _SN["names"]  # dansk
SHORT_EN = {**SHORT, **_SN.get("names_en", {})}
M = json.load(open(P("data", "matches-2026-27.json"), encoding="utf-8"))["matches"]
DA = {"ENG":"England","ITA":"Italien","ESP":"Spanien","GER":"Tyskland","FRA":"Frankrig","POR":"Portugal","BEL":"Belgien","NED":"Holland","TUR":"Tyrkiet","GRE":"Grækenland","CZE":"Tjekkiet","POL":"Polen","DEN":"Danmark","NOR":"Norge","CYP":"Cypern","SUI":"Schweiz","AUT":"Østrig","HUN":"Ungarn","SCO":"Skotland","CRO":"Kroatien","SWE":"Sverige","ROU":"Rumænien","UKR":"Ukraine","AZE":"Aserbajdsjan","ISR":"Israel","SVN":"Slovenien","BUL":"Bulgarien","SVK":"Slovakiet","SRB":"Serbien","RUS":"Rusland","ISL":"Island","IRL":"Irland","ARM":"Armenien","LVA":"Letland","BIH":"Bosnien-Hercegovina","KOS":"Kosovo","FIN":"Finland","KAZ":"Kasakhstan","LIE":"Liechtenstein","ALB":"Albanien","MDA":"Moldova","FRO":"Færøerne","MKD":"Nordmakedonien","BLR":"Hviderusland","LTU":"Litauen","AND":"Andorra","GIB":"Gibraltar","MLT":"Malta","GEO":"Georgien","EST":"Estland","NIR":"Nordirland","LUX":"Luxembourg","MNE":"Montenegro","WAL":"Wales","SMR":"San Marino"}
FLAG = {"ENG":"gb-eng","ITA":"it","ESP":"es","GER":"de","FRA":"fr","POR":"pt","BEL":"be","NED":"nl","TUR":"tr","GRE":"gr","CZE":"cz","POL":"pl","DEN":"dk","NOR":"no","CYP":"cy","SUI":"ch","AUT":"at","HUN":"hu","SCO":"gb-sct","CRO":"hr","SWE":"se","ROU":"ro","UKR":"ua","AZE":"az","ISR":"il","SVN":"si","BUL":"bg","SVK":"sk","SRB":"rs","RUS":"ru","ISL":"is","IRL":"ie","ARM":"am","LVA":"lv","BIH":"ba","KOS":"xk","FIN":"fi","KAZ":"kz","LIE":"li","ALB":"al","MDA":"md","FRO":"fo","MKD":"mk","BLR":"by","LTU":"lt","AND":"ad","GIB":"gi","MLT":"mt","GEO":"ge","EST":"ee","NIR":"gb-nir","LUX":"lu","MNE":"me","WAL":"gb-wls","SMR":"sm"}
def places(r, code):
    # Pladser i 2028/29 (CL, EL, ECL) efter UEFA's adgangsliste 2024-27, jf. Wikipedia-tabellen
    if code == "LIE": return [0, 0, 1]
    if r <= 5: return [4, 2, 1]
    if r == 6: return [3, 2, 1]
    if r <= 12: return [2, 2, 1]
    if r <= 15: return [2, 1, 2]
    if r <= 33: return [1, 1, 2]
    if r <= 50: return [1, 0, 3]
    return [1, 0, 2]

# Adgangsliste (UEFA's standardliste i cyklussen 2024-27, også brugt i 2027/28; før årlige justeringer
# for titelholdere og Ruslands udelukkelse). Kilde: Wikipedia-sæsonartiklerne om UCL/UEL/UECL.
# Returnerer hvor mester, nr. 2-6 og pokalvinder starter: [turnering, runde].
def entry(r, code=None):
    def pick(rules):
        for lo, hi, comp, rnd in rules:
            if lo <= r <= hi: return [comp, rnd]
        return None
    e = {
      "champion": pick([(1,10,"UCL","LP"),(11,14,"UCL","PO"),(15,23,"UCL","Q2"),(24,55,"UCL","Q1")]),
      "second":   pick([(1,6,"UCL","LP"),(7,9,"UCL","Q3"),(10,15,"UCL","Q2"),(16,33,"UECL","Q2"),(34,55,"UECL","Q1")]),
      "third":    pick([(1,5,"UCL","LP"),(6,6,"UCL","Q3"),(7,12,"UEL","Q2"),(13,29,"UECL","Q2"),(30,50,"UECL","Q1")]),
      "fourth":   pick([(1,4,"UCL","LP"),(5,5,"UCL","Q3"),(6,6,"UEL","Q2"),(7,15,"UECL","Q2")]),
      "fifth":    pick([(1,5,"UEL","LP"),(6,6,"UECL","Q2")]),
      "sixth":    pick([(1,5,"UECL","PO")]),
      "cup":      pick([(1,7,"UEL","LP"),(8,12,"UEL","PO"),(13,15,"UEL","Q3"),(16,20,"UEL","Q2"),(21,33,"UEL","Q1"),(34,44,"UECL","Q2"),(45,55,"UECL","Q1")]),
    }
    if code == "LIE": e = {"cup": e["cup"]}
    return {k: v for k, v in e.items() if v}
_H = json.load(open(P("data", "history.json"), encoding="utf-8"))["seasons"]
RANK_2526 = {a["code"]: a["rank"] for a in _H["2025/26"]["associations"]}
SEASON_HIST, RANK_HIST = {}, {}
for sname, sv in _H.items():
    if sv.get("type") != "final": continue
    for a in sv["associations"]:
        SEASON_HIST.setdefault(a["code"], {}).update(a["seasons"])
        RANK_HIST.setdefault(a["code"], {})[sname] = a["rank"]
# Indeværende sæson: brug vores egen beregning (scripts/check-season.ts), så ranglisten følger kampene live.
# Wikipedias tabel bruges til tidligere sæsoner og som kontrol (data/verification.json).
_CALC = P("data", "season-calc.json")
if os.path.exists(_CALC):
    _calc = json.load(open(_CALC, encoding="utf-8"))
    for a in R["associations"]:
        cur = max(a["seasons"])
        if a["code"] in _calc and a["code"] != "RUS":
            a["seasons"][cur] = _calc[a["code"]]
            a["total"] = round(sum(a["seasons"].values()), 3)
    _cur = max(R["associations"][0]["seasons"])
    for i, a in enumerate(sorted(R["associations"], key=lambda a: (-a["total"], -a["seasons"][_cur], a["rank"]))):
        a["rank"] = i + 1
assoc = []
for a in R["associations"]:
    assoc.append({"code": a["code"], "name": DA[a["code"]], "nameEn": a["name"], "flag": FLAG[a["code"]], "rank": a["rank"], "previousRank": a["previousRank"],
        "seasons": {k.replace("–", "/"): v for k, v in a["seasons"].items()}, "total": a["total"],
        "teamsActive": a["teamsActive"], "teamsTotal": a["teamsTotal"], "places2028": places(a["rank"], a["code"]),
        "seasonHistory": dict(sorted({**SEASON_HIST.get(a["code"], {}), **{k.replace("–", "/"): v for k, v in a["seasons"].items()}}.items())),
        "rankHistory": {**RANK_HIST.get(a["code"], {}), "2026/27": a["rank"]},
        "dropOut": {"season": min(k.replace("–", "/") for k in a["seasons"]), "points": a["seasons"][min(a["seasons"])]},
        "entry2027": entry(RANK_2526[a["code"]], a["code"]) if a["code"] in RANK_2526 else None, "rank2526": RANK_2526.get(a["code"]),
        "entry2028": entry(a["rank"], a["code"])})
# Klublogoer (API-Football, kun til identifikation; se scripts/fetch_logos.py)
_LM = P("data", "logo-map.json")
LOGO_BASE = "https://cdn.jsdelivr.net/gh/brodersenjoachim-lab/uefa-koefficient@main/data/logos/"
LOGOS = {k: LOGO_BASE + v["file"] for k, v in json.load(open(_LM, encoding="utf-8"))["clubs"].items()} if os.path.exists(_LM) else {}
clubs = [{"id": c["association"] + ":" + c["name"], "name": c["name"], "short": SHORT_EN.get(c["name"], c["name"]),
          "shortDa": SHORT.get(c["name"], c["name"]), "logo": LOGOS.get(c["association"] + ":" + c["name"]), "association": c["association"],
          "competition": c["competition"], "active": c["active"], "points": c["points"],
          # points = kamppoint + CL-deltagelsesbonus (simulatoren lægger selv placeringsbonus til);
          # seasonPoints = samlede landepoint inkl. optjent placerings-/1/8-finalebonus; events = pointgivende hændelser
          "bonusPoints": c.get("bonusPoints", 0), "seasonPoints": c.get("seasonPoints", c["points"]),
          "events": c.get("events", [])} for c in C]
upcoming = [m for m in M if m["homeGoals"] is None]
# Klubbokse for afsluttede sæsoner (landepoint pr. klub, se scripts/season_tiles.py)
_SC = P("data", "season-clubs.json")
PAST_CLUBS = {}
if os.path.exists(_SC):
    for sk, cl in json.load(open(_SC, encoding="utf-8"))["seasons"].items():
        PAST_CLUBS[sk] = sorted([{"id": cid, "name": cid.split(":", 1)[1], "short": SHORT_EN.get(cid.split(":", 1)[1], cid.split(":", 1)[1]),
            "shortDa": SHORT.get(cid.split(":", 1)[1], cid.split(":", 1)[1]), "logo": LOGOS.get(cid), "association": cid.split(":", 1)[0],
            "competition": v["competition"], "mainStage": v["mainStage"], "points": v["points"]} for cid, v in cl.items()],
            key=lambda c: (c["association"], -c["points"], c["name"]))

# Seneste kamprunde: spillede kampe inden for 3 dage før sidste spilledag (en UEFA-kampuge).
# Bruges til pile op/ned: placering før runden vs. nu.
import datetime as _dt, math
_played = [m for m in M if m["homeGoals"] is not None]
last_round = None
if _played:
    _last = max(_dt.date.fromisoformat(m["date"]) for m in _played)
    _rnd = [m for m in _played if (_last - _dt.date.fromisoformat(m["date"])).days <= 3]
    last_round = {"from": min(m["date"] for m in _rnd), "to": max(m["date"] for m in _rnd), "matches": len(_rnd)}
    # Point i runden pr. klub: alle hændelser (kampe og bonusser) med dato i rundens interval
    _delta = {}
    for c in clubs:
        d = sum(e["points"] for e in c["events"] if last_round["from"] <= (e.get("date") or "") <= last_round["to"])
        if d: _delta[c["id"]] = d
    for c in clubs:
        c["roundPoints"] = _delta.get(c["id"], 0)
    _tr = lambda x: math.floor(x * 1000 + 1e-9) / 1000
    _sum = {}
    for c in clubs:
        _sum[c["association"]] = _sum.get(c["association"], 0) + c["seasonPoints"]
    _sumd = {}
    for k, v in _delta.items():
        _sumd[k.split(":")[0]] = _sumd.get(k.split(":")[0], 0) + v
    _before = {}
    for a in assoc:
        t = a["teamsTotal"] or 1
        change = _tr(_sum.get(a["code"], 0) / t) - _tr((_sum.get(a["code"], 0) - _sumd.get(a["code"], 0)) / t)
        cur = a["seasons"].get("2026/27", 0)
        _before[a["code"]] = (round(a["total"] - change, 3), round(cur - change, 3))
        # Tilvækst i landets koefficient siden før seneste runde (til tooltip på pointtallet)
        a["roundChange"] = round(change, 3)
    for a in assoc:
        tot, ses = _before[a["code"]]
        a["rankBeforeRound"] = 1 + sum(1 for o in assoc if o["code"] != a["code"] and (_before[o["code"]][0], _before[o["code"]][1]) > (tot, ses))
    for c in clubs:
        pb = c["seasonPoints"] - _delta.get(c["id"], 0)
        c["seasonRankBeforeRound"] = 1 + sum(1 for o in clubs if (o["seasonPoints"] - _delta.get(o["id"], 0)) > pb)
# Sæsonrang blandt alle klubber (samlede landepoint i denne sæson)
for i, c in enumerate(clubs):
    c["seasonRank"] = 1 + sum(1 for o in clubs if o["seasonPoints"] > c["seasonPoints"])

# PLACEHOLDER-odds (ikke rigtige bookmakerodds): simpel styrkemodel ud fra landets
# 5-års-koefficient og klubbens point pr. ligafasekamp. Erstattes af rigtige odds senere.
import math
# Hældning i 1X2-modellen; 1,1 gav bedst log-loss i backtest på 2024/25 og 2025/26 (scripts/backtest.py)
SLOPE = 1.1
TOTAL = {a["code"]: a["total"] for a in assoc}
ppg = {}
for m in M:
    if m["phase"] != "main" or m["homeGoals"] is None: continue
    for side, other, g, og in (("home", "away", m["homeGoals"], m["awayGoals"]), ("away", "home", m["awayGoals"], m["homeGoals"])):
        k = m[side + "Assoc"] + ":" + m[side]
        pts, n = ppg.get(k, (0, 0))
        ppg[k] = (pts + (3 if g > og else 1 if g == og else 0), n + 1)
_CR = json.load(open(P("data", "club-ranking.json"), encoding="utf-8"))["clubs"] if os.path.exists(P("data", "club-ranking.json")) else []
CLUBCOEF = {c["id"]: c["coefficient"] for c in _CR}
def rating(assoc_code, club):
    # Halvt landets 5-års-koefficient, halvt klubbens egen 5-års-koefficient, plus form i ligafasen
    pts, n = ppg.get(assoc_code + ":" + club, (0, 0))
    lt = math.log(max(TOTAL.get(assoc_code, 1), 1))
    lc = math.log(max(CLUBCOEF.get(assoc_code + ":" + club, TOTAL.get(assoc_code, 1) * 0.2), 1))
    return 0.5 * lt + 0.5 * lc + 0.45 * (pts / n if n else 1.2)
def placeholder_odds(m):
    d = rating(m["homeAssoc"], m["home"]) - rating(m["awayAssoc"], m["away"]) + 0.3
    p_draw = max(0.18, 0.28 - 0.06 * min(abs(d), 1.7))
    p_home = (1 - p_draw) / (1 + math.exp(-SLOPE * d))
    p_away = 1 - p_draw - p_home
    probs = [p_home, p_draw, p_away]
    return {"source": "placeholder", "probs": [round(x, 3) for x in probs],
            "odds": [round(1 / (x * 1.06), 2) for x in probs]}
# Rigtige bookmakerodds (konsensus fra scripts/fetch_odds.py), hvis de findes. Kampe uden odds
# (fx kvalifikation i EL/ECL eller kampe langt ude) får reservemodellen ovenfor.
import sys
sys.path.insert(0, P("scripts"))
from odds_lib import match_events
_OC = json.load(open(P("data", "odds-consensus.json"), encoding="utf-8")) if os.path.exists(P("data", "odds-consensus.json")) else {"events": []}
_ALIAS = json.load(open(P("data", "odds-aliases.json"), encoding="utf-8")) if os.path.exists(P("data", "odds-aliases.json")) else {}
_open = [{"id": i, "date": m["date"], "home": m["home"], "away": m["away"]} for i, m in enumerate(M) if m["homeGoals"] is None]
BOOK = match_events(_open, [{**e, "home_team": e["home"], "away_team": e["away"], "commence_time": e["commence"]} for e in _OC["events"]], _ALIAS)
_unmatched = len(_OC["events"]) - len(BOOK)
if _OC["events"]: print(f"odds: {len(BOOK)} kampe matchet med bookmakerodds, {_unmatched} uden match (tilføj evt. i data/odds-aliases.json)")
# Klubstyrke: reservemodellens rating, kalibreret mod bookmakerkonsensus hvor den findes
# (mindste kvadrater med træk mod modellen, så klubber med få odds-kampe ikke flyver af sted).
# Bruges til kampe uden odds og til knockoutrunderne i Monte Carlo-prognosen.
def _logit(x): return math.log(x / (1 - x))
STRENGTH0 = {}
for m in M:
    if m["phase"] != "main": continue
    for side in ("home", "away"):
        STRENGTH0[m[side + "Assoc"] + ":" + m[side]] = rating(m[side + "Assoc"], m[side])
STRENGTH = dict(STRENGTH0)
_obs = []
for i, ev in BOOK.items():
    mm = M[i]
    ph, pa = ev["probs"][0], ev["probs"][2]
    h, a = mm["homeAssoc"] + ":" + mm["home"], mm["awayAssoc"] + ":" + mm["away"]
    if h in STRENGTH and a in STRENGTH and ph > 0 and pa > 0:
        _obs.append((h, a, _logit(ph / (ph + pa)) / SLOPE - 0.3))
LAMBDA = 0.3
for _ in range(300):
    grad = {k: LAMBDA * (STRENGTH[k] - STRENGTH0[k]) for k in STRENGTH}
    for h, a, dt in _obs:
        e = STRENGTH[h] - STRENGTH[a] - dt
        grad[h] += e; grad[a] -= e
    for k in STRENGTH: STRENGTH[k] -= 0.1 * grad[k]
def placeholder_odds(m):
    h, a = m["homeAssoc"] + ":" + m["home"], m["awayAssoc"] + ":" + m["away"]
    d = STRENGTH.get(h, rating(m["homeAssoc"], m["home"])) - STRENGTH.get(a, rating(m["awayAssoc"], m["away"])) + 0.3
    p_draw = max(0.18, 0.28 - 0.06 * min(abs(d), 1.7))
    p_home = (1 - p_draw) / (1 + math.exp(-SLOPE * d))
    probs = [p_home, p_draw, 1 - p_draw - p_home]
    return {"source": "placeholder", "probs": [round(x, 3) for x in probs],
            "odds": [round(1 / (x * 1.06), 2) for x in probs]}
for c in clubs:
    if c["id"] in STRENGTH: c["strength"] = round(STRENGTH[c["id"]], 3)
def match_odds(i, m):
    ev = BOOK.get(i)
    if ev:
        return {"source": "bookmakers", "probs": ev["probs"], "books": ev["books"], "fetchedAt": _OC.get("fetchedAt"),
                "odds": [round(1 / x, 2) for x in ev["probs"]]}  # fair odds uden margin
    return placeholder_odds(m)
# Alle ligafasekampe (spillede og kommende) til simulator og maks. potentiale
def lm(i, m):
    o = {"id": f'{m["competition"]}-{i}', "competition": m["competition"], "date": m["date"],
         "home": m["homeAssoc"] + ":" + m["home"], "away": m["awayAssoc"] + ":" + m["away"],
         "homeGoals": m["homeGoals"], "awayGoals": m["awayGoals"]}
    if m.get("aet"): o["aet"] = True
    if m.get("time"): o["time"] = m["time"]  # lokal tid (CET) som på Wikipedia
    if m["homeGoals"] is None: o["odds"] = match_odds(i, m)
    return o
league = [lm(i, m) for i, m in enumerate(M) if m["phase"] == "main"]

# Form og indbyrdes opgør (kun europæiske kampe; vi har ikke ligadata). Bruges i simulatoren ved klik på en kamp.
import club_history as _ch
_ROUND = {"LP": "LP", "GS": "GS", "KPO": "KPO", "R16": "R16", "QF": "QF", "SF": "SF", "F": "F", "PR": "Q", "Q1": "Q", "Q2": "Q", "Q3": "Q", "PO": "Q"}
_past = []
for _s in ("2022–23", "2023–24", "2024–25", "2025–26"):
    try:
        _ms, _ = _ch.parse_season(_s)
    except Exception as e:  # historik er pynt: sitet virker uden
        print("h2h: kunne ikke læse", _s, e); continue
    for x in _ms:
        if x.get("date"):
            _past.append({"date": x["date"], "competition": x["comp"], "round": _ROUND.get(x["round"], x["round"]),
                          "home": x["home"], "away": x["away"], "homeGoals": x["hg"], "awayGoals": x["ag"]})
_cur = [{"date": m["date"], "competition": m["competition"], "round": "LP" if m["phase"] == "main" else "Q",
         "home": m["homeAssoc"] + ":" + m["home"], "away": m["awayAssoc"] + ":" + m["away"],
         "homeGoals": m["homeGoals"], "awayGoals": m["awayGoals"]} for m in M if m["homeGoals"] is not None and m.get("date")]
_all = sorted(_past + _cur, key=lambda x: x["date"], reverse=True)
H2H = {}
for o in league:
    if o["homeGoals"] is not None: continue
    pair = {o["home"], o["away"]}
    meet = [x for x in _all if {x["home"], x["away"]} == pair][:6]
    if meet: H2H[o["id"]] = meet
FORM = {}
for x in sorted(_cur, key=lambda x: x["date"], reverse=True):
    for side, other, gf, ga in (("home", "away", x["homeGoals"], x["awayGoals"]), ("away", "home", x["awayGoals"], x["homeGoals"])):
        lst = FORM.setdefault(x[side], [])
        if len(lst) < 5:
            lst.append({"date": x["date"], "competition": x["competition"], "opponent": x[other], "home": side == "home",
                        "goalsFor": gf, "goalsAgainst": ga, "result": "W" if gf > ga else "D" if gf == ga else "L"})
for c in clubs:
    if c["id"] in FORM and c["id"] in STRENGTH: c["form"] = FORM[c["id"]]
print(f"h2h: {len(H2H)} kommende kampe med tidligere europæiske opgør, form for {sum(1 for c in clubs if 'form' in c)} klubber")
qualifying = [lm(i, m) for i, m in enumerate(M) if m["phase"] == "qualifying"]
import datetime
out = {"season": "2026/27", "pastSeasonClubs": PAST_CLUBS, "asOf": R["asOf"], "generatedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
       "verification": json.load(open(P("data", "verification.json"))) if os.path.exists(P("data", "verification.json")) else None, "source": "UEFA via Wikipedia (CC BY-SA 4.0)",
       "oddsSource": {"fetchedAt": _OC.get("fetchedAt"), "matched": len(BOOK)}, "lastRound": last_round, "matchesPlayed": len(M) - len(upcoming), "matchesTotal": len(M),
       "associations": assoc, "clubs": clubs, "logos": LOGOS, "leaguePhase": league, "h2h": H2H, "leagueTables": json.load(open(P("data", "league-tables-2026-27.json"), encoding="utf-8")) if os.path.exists(P("data", "league-tables-2026-27.json")) else {}, "qualifying": qualifying,
       "upcoming": [{"id": f'{m["competition"]}-{M.index(m)}', "date": m["date"], "time": m.get("time"), "competition": m["competition"], "home": SHORT.get(m["home"], m["home"]), "homeAssoc": m["homeAssoc"],
                     "away": SHORT.get(m["away"], m["away"]), "awayAssoc": m["awayAssoc"]} for m in upcoming]}
json.dump(out, open(P("data", "site-data.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("site-data.json:", len(assoc), "lande,", len(clubs), "klubber,", len(upcoming), "kommende kampe")
