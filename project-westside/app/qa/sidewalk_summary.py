import json,glob,collections
T=collections.defaultdict(collections.Counter);K=collections.Counter();S={};ex=0;W=collections.Counter()
for f in sorted(glob.glob('qa/out/sidewalk-*of*.json')):
    d=json.load(open(f));ex+=d['excluded']
    for k,v in d['totals'].items():T[k].update(v)
    for i in d['issues']:K[i['kind']]+=1;S.setdefault(i['kind'],[]).append(i);W[i['street']]+=1
for k,v in T.items():print(f"{k}: {v['clean']}/{v['edges']} clean, {v['km']:.0f} km")
print('excluded (indoor, private, tunnel):',ex)
for k,n in K.most_common():print(n,k,[(i['edge'],i['at'],i['size']) for i in sorted(S[k],key=lambda i:-i['size'])[:4]])
json.dump(dict(totals=T,excluded=ex,kinds=K,report=[[f"Inspect every {k}",f"{v['clean']:,} of {v['edges']:,} clean",f"{v['km']:.0f} km walked"] for k,v in T.items()]),open('qa/out/sidewalk-summary.json','w'))
