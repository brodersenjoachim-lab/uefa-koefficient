"""Sammenligner data/club-ranking.json med Wikipedias top 25 (klubkoefficient). Brug: python3 -I scripts/check-club-ranking.py .cache/wiki/coef.txt"""
import json,re,sys
import os; r=json.load(open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),'data','club-ranking.json')))
t=open(sys.argv[1]).read()
sec=t[t.index('===Current club ranking==='):t.index('===Club point allocations===')]
sec=re.sub(r'<!--.*?-->','',sec,flags=re.S)
hdr=re.findall(r"^!\s*(\d{4}–\d{2})\s*$",sec,re.M)
rows=re.split(r'\n\|-',sec)[1:]
ok=0;n=0
for row in rows:
  m=re.search(r"\[\[(?:[^|\]]*\|)?([^\]]+)\]\]\s*\|\|\s*\{\{flagicon\|([A-Z]{3})",row)
  vals=[float(v) for v in re.findall(r"^\|\s*'*(\d+\.\d+)",row,re.M)]
  if not m or len(vals)<6: continue
  name,code=m.groups(); n+=1
  mine=[c for c in r['clubs'] if c['association']==code and c['name']==name]
  if not mine: print('MISSING',name,code); continue
  c=mine[0]; mv=[c['seasons'].get(h.replace('–','/'),0) for h in hdr]+[c['points']]
  good=all(abs(a-b)<0.01 for a,b in zip(mv,vals[:6]))
  ok+=good
  if not good: print('XX',name,vals[:6],'mine',mv)
print(ok,'/',n)
