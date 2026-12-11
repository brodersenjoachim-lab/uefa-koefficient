"""Samler data til sitet i én fil: data/site-data.json. Brug: python3 -I scripts/build-site-data.py"""
import json, os
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = lambda *p: os.path.join(root, *p)
R = json.load(open(P("data", "ranking-wikipedia.json"), encoding="utf-8"))
C = json.load(open(P("data", "clubs-2026-27.json"), encoding="utf-8"))["clubs"]
SHORT = json.load(open(P("data", "club-short-names.json"), encoding="utf-8"))["names"]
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
assoc = []
for a in R["associations"]:
    assoc.append({"code": a["code"], "name": DA[a["code"]], "flag": FLAG[a["code"]], "rank": a["rank"], "previousRank": a["previousRank"],
        "seasons": {k.replace("–", "/"): v for k, v in a["seasons"].items()}, "total": a["total"],
        "teamsActive": a["teamsActive"], "teamsTotal": a["teamsTotal"], "places2028": places(a["rank"], a["code"])})
clubs = [{"id": c["association"] + ":" + c["name"], "name": c["name"], "short": SHORT.get(c["name"], c["name"]), "association": c["association"],
          "competition": c["competition"], "active": c["active"], "points": c["points"]} for c in C]
upcoming = [m for m in M if m["homeGoals"] is None]
# Alle ligafasekampe (spillede og kommende) til simulator og maks. potentiale
league = [{"id": f'{m["competition"]}-{i}', "competition": m["competition"], "date": m["date"],
           "home": m["homeAssoc"] + ":" + m["home"], "away": m["awayAssoc"] + ":" + m["away"],
           "homeGoals": m["homeGoals"], "awayGoals": m["awayGoals"]}
          for i, m in enumerate(M) if m["phase"] == "main"]
out = {"season": "2026/27", "asOf": R["asOf"], "source": "UEFA via Wikipedia (CC BY-SA 4.0)",
       "matchesPlayed": len(M) - len(upcoming), "matchesTotal": len(M),
       "associations": assoc, "clubs": clubs, "leaguePhase": league,
       "upcoming": [{"id": f'{m["competition"]}-{M.index(m)}', "date": m["date"], "competition": m["competition"], "home": SHORT.get(m["home"], m["home"]), "homeAssoc": m["homeAssoc"],
                     "away": SHORT.get(m["away"], m["away"]), "awayAssoc": m["awayAssoc"]} for m in upcoming]}
json.dump(out, open(P("data", "site-data.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("site-data.json:", len(assoc), "lande,", len(clubs), "klubber,", len(upcoming), "kommende kampe")
