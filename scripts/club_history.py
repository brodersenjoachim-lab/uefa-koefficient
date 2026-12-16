"""Beregner UEFA's klubkoefficient (5 sæsoner) for alle klubber ud fra Wikipedia-kampsider.
Brug: python3 -I scripts/club_history.py
Input: data/raw-history/*.txt (2022-23 .. 2025-26, hentet af fetch_history_pages.py),
       data/matches-2026-27.json + .cache/wiki for den igangværende sæson (via clubs-2026-27-club.json),
       data/history.json (landenes 5-års-total til 20 %-gulvet).
Output: data/club-ranking.json.
Regler: UEFA's klubkoefficient, se Wikipedia "UEFA coefficient" -> Club point allocations.
Kilde: en.wikipedia.org (CC BY-SA 4.0)."""
import json, os, re, sys
from collections import defaultdict

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = lambda *p: os.path.join(root, *p)
RAW = P("data", "raw-history")

COMP_NAMES = {"UCL": ["UEFA Champions League"], "UEL": ["UEFA Europa League"],
              "UECL": ["UEFA Europa Conference League", "UEFA Conference League"]}
HEAD_RE = re.compile(r"^(=+)\s*(.*?)\s*\1\s*$")
BOX_START = re.compile(r"\{\{\s*(?:#invoke:\s*)?football box\s*(?:\|\s*main)?", re.I)
FIELD_RE = re.compile(r"^\|\s*([a-z0-9_]+)\s*=(.*)$", re.M)


def team(raw):
    code = re.search(r"fbaicon\|([A-Z]{3})", raw)
    name = re.sub(r"\{\{[^}]*\}\}", "", raw)
    link = re.search(r"\[\[(?:[^|\]]*\|)?([^\]]+)\]\]", name)
    name = link.group(1) if link else name
    name = re.sub(r"'''|<[^>]+>|\(.*?\)$", "", name).replace("&nbsp;", " ").strip()
    return name, code.group(1) if code else None


def boxes(text):
    """Giver (overskrifter, felter) for hver kampboks i teksten."""
    heads = {}
    pos_heads = []
    for m in re.finditer(r"^(=+)\s*(.*?)\s*\1\s*$", text, re.M):
        pos_heads.append((m.start(), len(m.group(1)), m.group(2)))
    for m in BOX_START.finditer(text):
        # find slutningen af boksen: tæl {{ }}
        i, depth = m.start(), 0
        while i < len(text):
            if text.startswith("{{", i): depth += 1; i += 2; continue
            if text.startswith("}}", i):
                depth -= 1; i += 2
                if depth == 0: break
                continue
            i += 1
        body = text[m.end():i - 2]
        for p, lvl, h in pos_heads:
            if p > m.start(): break
            heads[lvl] = h
            for k in list(heads):
                if k > lvl: del heads[k]
        yield " / ".join(heads[k] for k in sorted(heads)), {k.lower(): v.strip() for k, v in FIELD_RE.findall(body)}


def classify(path, fname):
    h = (path + " " + fname).lower()
    if "final" in fname.lower() and "_final" in fname.lower(): return "F"
    for key, rnd in [("preliminary", "PR"), ("first qualifying", "Q1"), ("second qualifying", "Q2"),
                     ("third qualifying", "Q3")]:
        if key in path.lower(): return rnd
    p = path.lower()
    if "knockout round play-off" in p or "knockout phase play-off" in p or "knockout play-off" in p: return "KPO"
    if "play-off round" in p: return "PO"
    if "round of 16" in p: return "R16"
    if "quarter-final" in p: return "QF"
    if "semi-final" in p: return "SF"
    if re.search(r"(^|/ )final", p): return "F"
    if "group " in p: return "GS"
    if "matchday" in p or "league phase" in fname.lower() or "league_phase" in fname.lower(): return "LP"
    return None


def score(f):
    s = f.get("score", "").replace("−", "–").replace("-", "–")
    m = re.search(r"(\d+)\s*–\s*(\d+)", s)
    return (int(m.group(1)), int(m.group(2))) if m else None


def _date(raw):
    """Kampdato som ISO ('2024-12-12') fra {{Start date|2024|12|12}} eller '12 December 2024'."""
    m = re.search(r"(\d{4})\|(\d{1,2})\|(\d{1,2})", raw)
    if m: return f"{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"
    months = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"]
    m = re.search(r"(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})", raw)
    if m and m.group(2).lower() in months:
        return f"{m.group(3)}-{months.index(m.group(2).lower()) + 1:02d}-{int(m.group(1)):02d}"
    return None


def parse_season(season, raw=RAW):
    """Kampe og tabeller for en afsluttet sæson ('2024–25')."""
    files = sorted(f for f in os.listdir(raw) if f.endswith(".txt"))
    end_year = str(int(season[:4]) + 1)
    matches, tables = [], defaultdict(list)  # tables[(comp, group)] = [klub-id i rækkefølge]
    for comp, names in COMP_NAMES.items():
        used = set()
        for fn in files:
            base = fn[:-4].replace("_", " ")
            ok_season = any(base.startswith(f"{season} {n}") for n in names)
            ok_final = any(base == f"{end_year} {n} final" for n in names)
            if not (ok_season or ok_final): continue
            # undgå dobbelt: hovedsiden og redirect-sider; brug kun fase-sider + finale
            sub = base.split(names[0])[-1] if names[0] in base else base.split(names[-1])[-1]
            if ok_season and sub.strip() == "": continue
            text = open(os.path.join(raw, fn), encoding="utf-8").read()
            if text.lstrip().upper().startswith("#REDIRECT"): continue
            key = re.sub(r"Europa Conference League", "Conference League", base)
            if key in used: continue
            used.add(key)
            # kvalifikations-hovedsiden for UECL linker kun til delsiderne
            for path, f in boxes(text):
                (h, hc), (a, ac) = team(f.get("team1", "")), team(f.get("team2", ""))
                sc = score(f)
                rnd = "F" if ok_final else classify(path, fn)
                if not (hc and ac and sc and rnd): continue
                pen = re.search(r"(\d+)\s*[–-]\s*(\d+)", f.get("penaltyscore", "").replace("−", "–"))
                matches.append({"comp": comp, "round": rnd, "group": path if rnd == "GS" else None,
                                "home": f"{hc}:{h}", "away": f"{ac}:{a}", "hg": sc[0], "ag": sc[1],
                                "pen": (int(pen.group(1)), int(pen.group(2))) if pen else None, "file": fn,
                                "date": _date(f.get("date", ""))})
            # tabeller (ligafase / grupper)
            for tm in re.finditer(r"\|\s*team_order\s*=\s*([A-Z0-9, ]+)", text):
                order = [c.strip() for c in tm.group(1).split(",") if c.strip()]
                seg = text[tm.start(): tm.start() + 80000]
                names_map = {}
                for nm in re.finditer(r"^\|\s*name_([A-Z0-9]+)\s*=(.*)$", seg, re.M):
                    n, c = team(nm.group(2))
                    if c: names_map[nm.group(1)] = f"{c}:{n}"
                ids = [names_map.get(c) for c in order]
                if None in ids or not ids: continue
                gh = None
                for m in re.finditer(r"^(=+)\s*(.*?)\s*\1\s*$", text[:tm.start()], re.M): gh = m.group(2)
                tables[(comp, ("Groups / " + gh) if "group" in (gh or "").lower() else "LP")] = ids
    for m in matches:
        m["home"] = ALIASES.get(m["home"], m["home"]); m["away"] = ALIASES.get(m["away"], m["away"])
    for k, ids in list(tables.items()):
        tables[k] = [ALIASES.get(i, i) for i in ids]
    # fjern dubletter (samme kamp på flere sider)
    seen, uniq = set(), []
    for m in matches:
        k = (m["comp"], m["round"], m["home"], m["away"], m["hg"], m["ag"])
        if k in seen: continue
        seen.add(k); uniq.append(m)
    matches = uniq
    # gruppetabeller beregnes, hvis de ikke står på siden (gamle formater)
    groups = defaultdict(list)
    for m in matches:
        if m["round"] == "GS": groups[(m["comp"], m["group"])].append(m)
    for (comp, g), ms in groups.items():
        if (comp, g) not in tables: tables[(comp, g)] = group_order(ms)
    return matches, tables


def _stats(ms, teams):
    st = {t: [0, 0, 0] for t in teams}  # point, målforskel, mål
    for m in ms:
        if m["home"] not in teams or m["away"] not in teams: continue
        for t, g, og in ((m["home"], m["hg"], m["ag"]), (m["away"], m["ag"], m["hg"])):
            st[t][0] += 3 if g > og else 1 if g == og else 0
            st[t][1] += g - og; st[t][2] += g
    return st


def group_order(ms):
    """Gruppestilling med UEFA's tiebreak: point, indbyrdes (point, MF, mål), samlet MF, mål."""
    teams = sorted({m["home"] for m in ms} | {m["away"] for m in ms})
    tot = _stats(ms, set(teams))
    def key(t):
        tied = {o for o in teams if tot[o][0] == tot[t][0]}
        h = _stats(ms, tied)[t] if len(tied) > 1 else [0, 0, 0]
        return (-tot[t][0], -h[0], -h[1], -h[2], -tot[t][1], -tot[t][2], t)
    return sorted(teams, key=key)


# Samme klub under forskellige navne på tværs af sæsoner -> navnet i den igangværende sæson
ALIASES = {"FRO:Víkingur Gøta": "FRO:Víkingur", "GIB:FCB Magpies": "GIB:Magpies", "HUN:MOL Fehérvár": "HUN:Fehérvár",
           "ITA:AC Milan": "ITA:Milan"}


def mp(m, cid):
    """Kamppoint (2/1/0); straffesparkskonkurrence tæller som uafgjort."""
    g, og = (m["hg"], m["ag"]) if m["home"] == cid else (m["ag"], m["hg"])
    return 2 if g > og else 1 if g == og else 0


POS_BONUS = lambda comp, pos: 0 if pos > 24 else ((25 - pos) * 0.125 if pos >= 9 else 2 + (9 - pos) * 0.25) if comp == "UECL" else (25 - pos) * 0.25
KO_BONUS_NEW = {"UCL": 1.5, "UEL": 1, "UECL": 0.5}
OLD_BONUS = {"UCL": {"R16": 5, "QF": 1, "SF": 1, "F": 1}, "UEL": {"R16": 1, "QF": 1, "SF": 1, "F": 1},
             "UECL": {"R16": 0, "QF": 0, "SF": 1, "F": 1}}
QUAL_ELIM = {"Q1": 1, "Q2": 1.5, "Q3": 2, "PO": 2.5}
MAIN_ROUNDS = ["LP", "GS", "KPO", "R16", "QF", "SF", "F"]
QROUNDS = ["PR", "Q1", "Q2", "Q3", "PO"]


LP_TOTAL = {"UCL": 144, "UEL": 144, "UECL": 108}


def season_points(season, matches, tables):
    new = int(season[:4]) >= 2024
    # placeringsbonus kun når ligafasen er færdigspillet
    lp_done = {c: sum(1 for m in matches if m["comp"] == c and m["round"] == "LP") >= LP_TOTAL[c] for c in LP_TOTAL}
    pts = defaultdict(float)
    clubs = set()
    by_club = defaultdict(list)
    for m in matches:
        for cid in (m["home"], m["away"]):
            by_club[cid].append(m); clubs.add(cid)
    for cid, ms in by_club.items():
        main = [m for m in ms if m["round"] in MAIN_ROUNDS]
        if not main:
            ecl_q = [m for m in ms if m["comp"] == "UECL" and m["round"] in QUAL_ELIM]
            if ecl_q:
                last = max(ecl_q, key=lambda m: QROUNDS.index(m["round"]))["round"]
                pts[cid] += QUAL_ELIM[last]
            continue
        # gruppe-/ligafase-konkurrence = første hovedturnering
        first = next(m for m in sorted(main, key=lambda m: MAIN_ROUNDS.index(m["round"])) if m["round"] in ("LP", "GS"))["comp"] if any(m["round"] in ("LP", "GS") for m in main) else main[0]["comp"]
        stage = [m for m in main if m["round"] in ("LP", "GS")]
        sp = sum(mp(m, cid) for m in stage)
        if first == "UEL": sp = max(sp, 3)
        if first == "UECL": sp = max(sp, 2.5)
        pts[cid] += sp
        if first == "UCL": pts[cid] += 6 if new else 4
        if new:
            t = tables.get((first, "LP"), [])
            if cid in t and lp_done[first]: pts[cid] += POS_BONUS(first, t.index(cid) + 1)
        else:
            for (comp, g), t in tables.items():
                if comp == first and g != "LP" and cid in t:
                    pos = t.index(cid) + 1
                    if comp == "UEL": pts[cid] += {1: 4, 2: 2}.get(pos, 0)
                    if comp == "UECL": pts[cid] += {1: 2, 2: 1}.get(pos, 0)
        # knockout fra 1/8-finalen (play-offs tæller ikke for klubber)
        ko = [m for m in main if m["round"] in ("R16", "QF", "SF", "F")]
        pts[cid] += sum(mp(m, cid) for m in ko)
        for comp in {m["comp"] for m in ko}:
            for rnd in ("R16", "QF", "SF", "F"):
                if any(m["round"] == rnd and m["comp"] == comp for m in ko):
                    pts[cid] += KO_BONUS_NEW[comp] if new else OLD_BONUS[comp][rnd]
    return pts


def main():
    hist = json.load(open(P("data", "history.json"), encoding="utf-8"))
    seasons = ["2022–23", "2023–24", "2024–25", "2025–26"]
    per = {}
    report = []
    for s in seasons:
        matches, tables = parse_season(s)
        per[s.replace("–", "/")] = season_points(s, matches, tables)
        report.append(f"{s}: {len(matches)} kampe, tabeller {sorted(set(k[0] + ':' + str(k[1])[:8] for k in tables))[:3]}… ({len(tables)})")
    # igangværende sæson: siderne som update.sh henter til .cache/wiki
    cur_season = "2026–27"
    matches, tables = parse_season(cur_season, P(".cache", "wiki"))
    lt_path = P("data", "league-tables-2026-27.json")  # tabellen er auto-genereret på Wikipedia: brug vores beregnede
    if os.path.exists(lt_path):
        for comp, v in json.load(open(lt_path, encoding="utf-8")).items():
            if v["order"]: tables[(comp, "LP")] = [ALIASES.get(i, i) for i in v["order"]]
    per["2026/27"] = season_points(cur_season, matches, tables)
    report.append(f"{cur_season}: {len(matches)} kampe")
    window = list(per)
    assoc_total = {a["code"]: a["total"] for a in json.load(open(P("data", "ranking-wikipedia.json"), encoding="utf-8"))["associations"]}
    sn = json.load(open(P("data", "club-short-names.json"), encoding="utf-8"))
    short_da, short_en = sn["names"], {**sn["names"], **sn.get("names_en", {})}
    ids = set().union(*[set(v) for v in per.values()])
    rows = []
    for cid in ids:
        code = cid.split(":", 1)[0]
        sv = {s: round(per[s].get(cid, 0.0), 3) for s in window}
        total = round(sum(sv.values()), 3)
        floor = round(0.2 * assoc_total.get(code, 0), 3)
        name = cid.split(":", 1)[1]
        rows.append({"id": cid, "name": name, "short": short_en.get(name, name), "shortDa": short_da.get(name, name), "association": code, "seasons": sv,
                     "points": total, "associationFloor": floor, "coefficient": max(total, floor),
                     "usesFloor": floor > total})
    rows.sort(key=lambda r: (-r["coefficient"], -r["seasons"][window[-1]], r["name"]))
    for i, r in enumerate(rows): r["rank"] = i + 1
    json.dump({"source": "Beregnet ud fra kampdata på en.wikipedia.org (CC BY-SA 4.0)", "window": window, "clubs": rows},
              open(P("data", "club-ranking.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("\n".join(report)); print("club-ranking.json:", len(rows), "klubber")


if __name__ == "__main__":
    main()
