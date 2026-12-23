# 대문·아이콘에 쓰는 시·도 모양. smooth=True 면 앱 안 지도처럼 경계를 매끈하게
from cat import *
import shapely
from shapely.affinity import translate,scale
from shapely.ops import linemerge,polygonize
from shapely.geometry import LineString
K=math.cos(math.radians(36.3));Z=2.05
VIS=['41','51','44','12','48','50']   # 칠한 땅
def lines(g):return [g] if g.geom_type=='LineString' else [l for l in getattr(g,'geoms',[]) if l.geom_type=='LineString']
def curve(l):
    p=list(l.coords);closed=p[0]==p[-1]
    for _ in range(4):
        q=[x for u,v in zip(p,p[1:]) for x in((.75*u[0]+.25*v[0],.75*u[1]+.25*v[1]),(.25*u[0]+.75*v[0],.25*u[1]+.75*v[1]))]
        p=q+[q[0]] if closed else [p[0]]+q[1:-1]+[p[-1]]
    return LineString(p)
def sido(src,smooth,tol=.15):
    P={f['properties']['code'][3:]:scale(translate(shape(f['geometry']).buffer(0),-127.75,-36.35),K*Z,Z,origin=(0,0)) for f in json.load(open(src))['features']}
    for a,bs in {'41':['11','28'],'44':['30','36'],'47':['27'],'48':['26','31']}.items():P[a]=unary_union([P[a]]+[P.pop(b) for b in bs]).buffer(.004).buffer(-.004) if not smooth else unary_union([P[a]]+[P.pop(b) for b in bs])
    if smooth:
        ks=list(P);gs=list(shapely.coverage_simplify([P[c] for c in ks],tol));own={c:[] for c in ks}
        for c in polygonize(unary_union([curve(l) for l in lines(linemerge(unary_union([g.boundary for g in gs])))])):
            a=[c.intersection(g).area for g in gs];i=max(range(len(a)),key=lambda j:a[j])
            if a[i]>c.area*.4:own[ks[i]].append(c)
        P={c:unary_union(o) for c,o in own.items()}
    P['50']=translate(P['50'],.35,1.15);P['47']=MultiPolygon([p for p in polys(P['47']) if p.centroid.x<3.6])
    return P
