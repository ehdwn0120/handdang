# 대문: python cover.py <출력> <가로 픽셀> <샘플> M s   (s = 매끈한 경계. 옆에 Jua.ttf, fonttools 필요)
from title import *
out,w,sm=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]);p_=PALS[sys.argv[4]];SEA,BASE,OFF,ON,PT,TR=[p_[k] for k in('sea','base','off','on','pt','tree')]
G='/home/user/kimgane-map/public/geo/kr/sido.json';SMOOTH=len(sys.argv)>5
slab(Polygon([(-30,-30),(30,-30),(30,30),(-30,30)]),-.6,0,SEA,.05)
P=sido(G,SMOOTH)
land=unary_union(list(P.values()))
base=unary_union([rnd(p.buffer(.13),.13) for p in polys(land) if p.area>.012])
slab(base,.01,.26,BASE,.09)
for c,g in P.items():
    for p in polys(g):
        if p.area<.02:continue
        q=rnd(p.buffer(-.028),.15 if p.area>.35 else .06)
        if not q.is_empty:slab(q,.2,.6 if c in VIS else .38,ON if c in VIS else OFF,.085)
def blob(x,y,r,cc):slab(Point_(x,y,r+.09),.01,.2,BASE,.07);slab(Point_(x,y,r),.16,.42,cc,min(.09,r*.6))
def Point_(x,y,r):
    return Polygon([(x+r*(1+.12*math.sin(3*t))*math.cos(t),y+r*.85*(1+.12*math.sin(3*t))*math.sin(t)) for t in [i*math.pi/30 for i in range(60)]])
blob(2.85,2.2,.2,ON);blob(3.24,1.98,.08,OFF);blob(3.4,2.12,.06,OFF)     # 울릉도 독도
A=0
flag((1.45,2.75,.55),.66,PT,ang=0,tilt=-.42)
jx=P['50'].centroid;flag((jx.x,jx.y-.05,.55),.5,PT,ang=0,tilt=-.42)
cat('nyang',(-1.35,.1,.55),.74,.05,(-.4,0),hold=PT);cat('nabi',(1.35,-1.9,.55),.72,-.05,(-.4,0),wave=False)
for x,y,s in [(.55,3.2,.5),(.95,2.9,.38)]:tree((x,y,.55),s,TR)
st=Polygon([(-1.6,-2.0),(-.1,-1.86),(-.05,-1.22),(-.8,-1.3),(-1.6,-1.2)]);slab(rnd(st,.1).intersection(rnd(P['52'].buffer(-.06),.08)),.34,.46,ON,.045)
roller((-.12,-1.5,.46),.52,1.35,ON)
for l,s in [((-3.0,3.5,1.2),.6),((2.75,-3.9,1.2),.7)]:cloud(l,s)
title(6.7,('#ffffff','#1d8068'))
area((-7,-3,13),6,1650,'#fff8ee',(0,0,0));area((9,-7,8),8,300,'#dff1ff')
render(out,w,round(w*852/393),(0,-8.6,14.5),(.0,.3,.3),15.9,'#eef8ff',.7,sm)
