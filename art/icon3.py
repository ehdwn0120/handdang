# 앱 아이콘: 지도가 주인공. python icon3.py <출력> <픽셀> <샘플> <0 깃발만 | 1 작은 고양이> <화면 폭>
from land import *
out,px,sm,cats,wide=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]=='1',float(sys.argv[5]);p_=PALS['M']
slab(Polygon([(-40,-40),(40,-40),(40,40),(-40,40)]),-.6,0,'#9fd0ef',.05)
P=sido('/home/user/kimgane-map/public/geo/kr/sido.json',True,.24)
P={c:unary_union([p for p in polys(g) if p.area>.12]) for c,g in P.items()};P['50']=scale(translate(P['50'],.15,.35),1.15,1.15)
slab(unary_union([rnd(p.buffer(.24),.2) for g in P.values() for p in polys(g)]),.01,.42,'#ffffff',.14)
for c,g in P.items():
    for p in polys(g):
        q=rnd(p.buffer(-.045),.14)
        if not q.is_empty:slab(q,.3,.95 if c in VIS else .8,p_['on'] if c in VIS else '#c4f0e0',.15)
if cats:
    flag((.55,1.0,.8),1.25,p_['pt'],h=2.5,tilt=-.35)
    cat('nyang',(-1.0,-1.35,.9),.78,.05,(-.35,0));cat('nabi',(1.0,-1.75,.9),.76,-.05,(-.35,0),wave=False)
else:flag((-.25,-.1,.8),1.75,p_['pt'],h=2.3,tilt=-.35)
area((-7,-6,13),6,1750,'#fff8ee',(0,0,0));area((9,-7,8),8,320,'#dff1ff')
render(out,px,px,(0,-10.5,14),(.12,.12,.3),wide,'#eef8ff',.68,sm)
