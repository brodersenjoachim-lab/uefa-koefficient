"""Test af odds-konsensus og navnematch. Kør: python3 -I test/test_odds.py"""
import os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "scripts"))
from odds_lib import devig, consensus, similar, match_events

def ev(home, away, date, *books):
    return {"home_team": home, "away_team": away, "commence_time": date + "T20:00:00Z",
            "bookmakers": [{"key": f"b{i}", "markets": [{"key": "h2h", "outcomes": [
                {"name": home, "price": p[0]}, {"name": "Draw", "price": p[1]}, {"name": away, "price": p[2]}]}]}
                for i, p in enumerate(books)]}

class Odds(unittest.TestCase):
    def test_devig_sums_to_one(self):
        p = devig([2.0, 3.4, 3.8])
        self.assertAlmostEqual(sum(p), 1)
        self.assertGreater(p[0], p[2])

    def test_consensus_median(self):
        c = consensus(ev("A", "B", "2027-01-20", (2.0, 3.5, 3.8), (2.1, 3.4, 3.6), (1.5, 4, 6)))
        self.assertEqual(c["books"], 3)
        self.assertAlmostEqual(sum(c["probs"]), 1, places=2)

    def test_names(self):
        pairs = [("FC Copenhagen", "Copenhagen"), ("Bodo/Glimt", "Bodø/Glimt"), ("Atletico Madrid", "Atlético Madrid"),
                 ("Paris Saint Germain", "Paris Saint-Germain"), ("Salzburg", "Red Bull Salzburg"), ("AC Milan", "Milan"),
                 ("Hearts", "Heart of Midlothian"), ("Sporting Lisbon", "Sporting CP"), ("FC Midtjylland", "Midtjylland"),
                 ("Fenerbahce", "Fenerbahçe"), ("Brighton and Hove Albion", "Brighton & Hove Albion"), ("AGF Aarhus", "AGF")]
        for a, b in pairs:
            self.assertGreaterEqual(similar(a, b), 0.5, (a, b))
        self.assertLess(similar("Real Madrid", "Real Betis"), 0.6)

    def test_match_by_date_and_names(self):
        matches = [{"id": 1, "date": "2027-01-20", "home": "Real Madrid", "away": "Midtjylland"},
                   {"id": 2, "date": "2027-01-20", "home": "Real Betis", "away": "Celtic"},
                   {"id": 3, "date": "2027-01-28", "home": "Real Madrid", "away": "Lens"}]
        evs = [ev("Real Madrid", "FC Midtjylland", "2027-01-20", (1.3, 6, 9)),
               ev("Real Betis", "Celtic", "2027-01-21", (1.9, 3.5, 4)),
               ev("Unknown FC", "Nobody", "2027-01-20", (2, 3, 4))]
        m = match_events(matches, evs)
        self.assertEqual(set(m), {1, 2})
        self.assertEqual(m[1]["away_team"], "FC Midtjylland")

if __name__ == "__main__":
    unittest.main()
