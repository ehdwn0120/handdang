from cat import *
from shapely.affinity import translate,scale
out,w,sm=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]);p_=PALS[sys.argv[4]];SEA,BASE,OFF,ON,PT,TR=[p_[k] for k in('sea','base','off','on','pt','tree')]
G='/home/user/kimgane-map/public/geo/kr/sido.json';K=math.cos(math.radians(36.3));Z=2.05
slab(Polygon([(-30,-30),(30,-30),(30,30),(-30,30)]),-.6,0,SEA,.05)
P={}
for f in json.load(open(G))['features']:
    c=f['properties']['code'][3:];g=shape(f['geometry']).buffer(0)
    g=translate(g,-127.75,-36.35)
    g=scale(g,K*Z,Z,origin=(0,0))
    if c=='50':g=translate(g,.35,1.15)
    if c=='47':g=MultiPolygon([p for p in polys(g) if p.centroid.x<3.6])
    P[c]=g
land=unary_union(list(P.values()))
base=unary_union([rnd(p.buffer(.13),.13) for p in polys(land) if p.area>.012])
slab(base,.01,.26,BASE,.09)
for a,bs in {'41':['11','28'],'44':['30','36'],'47':['27'],'48':['26','31']}.items():P[a]=unary_union([P[a].buffer(.012)]+[P.pop(b).buffer(.012) for b in bs])
VIS=['41','51','44','12','48','50']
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
for n,(ch,cc,fc) in enumerate(zip('한땅한땅',['#ffffff']*4,[PT]*4)):
    x=-2.31+n*1.54;y=6.75+(.1 if n%2 else -.05);t=[.06,-.05,.05,-.07][n]
    from shapely.geometry import box
    from shapely.affinity import rotate
    slab(rnd(rotate(box(x-.69,y-.78,x+.69,y+.78),t,use_radians=True),.24),.01,.5,cc,.13);o=letter(ch,x,y,.53,1.36,fc);o.rotation_euler[2]=t
area((-7,-3,13),6,1650,'#fff8ee',(0,0,0));area((9,-7,8),8,300,'#dff1ff')
render(out,w,round(w*852/393),(0,-8.6,14.5),(.0,.3,.3),15.9,'#eef8ff',.7,sm)
