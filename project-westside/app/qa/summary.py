import json,glob,collections,sys
t=collections.Counter();r=collections.Counter();c=collections.Counter();F=[]
for f in sorted(glob.glob('qa/out/robot-*.json')):
    d=json.load(open(f));m=d['mode'];t[m+' edges']+=d['edges'];t[m+' passed']+=d['passed'];t[m+' km']+=d['km'];t[m+' simHours']+=d['simHours'];t['below']+=d['belowTerrain'];F+=d['fails']
for x in F:c[(x['mode'],x['cls'],x['reason'],'bridge' if x.get('fl',0)&8 else '')]+=1
print({k:round(v,1) for k,v in t.items()});[print(k,v) for k,v in c.most_common(30)]
for x in F[:int(sys.argv[1]) if len(sys.argv)>1 else 0]:print({k:x.get(k) for k in('edge','mode','cls','name','fl','len','at','progress','off')})
