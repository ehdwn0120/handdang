# 대문 제목: 흰 글자 + 짙은 초록 받침 (sy 는 비스듬히 보는 만큼만 보정)
from land import *
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
_f=TTFont('Jua.ttf')
def glyph(ch):
    gs=_f.getGlyphSet();pen=DecomposingRecordingPen(gs);gs[_f.getBestCmap()[ord(ch)]].draw(pen);cs=[];p=[]
    for op,a in pen.value:
        if op=='moveTo':p=[a[0]]
        elif op=='lineTo':p.append(a[0])
        elif op=='qCurveTo':
            pts=list(a)
            for i in range(len(pts)-1):
                c=pts[i];e=pts[i+1] if i==len(pts)-2 else ((c[0]+pts[i+1][0])/2,(c[1]+pts[i+1][1])/2);s=p[-1]
                p+=[((1-t)**2*s[0]+2*t*(1-t)*c[0]+t*t*e[0],(1-t)**2*s[1]+2*t*(1-t)*c[1]+t*t*e[1]) for t in(j/8 for j in range(1,9))]
        elif op=='curveTo':
            s=p[-1];b,c,e=a;p+=[tuple((1-t)**3*s[k]+3*t*(1-t)**2*b[k]+3*t*t*(1-t)*c[k]+t**3*e[k] for k in(0,1)) for t in(j/8 for j in range(1,9))]
        elif op in('closePath','endPath') and len(p)>2:cs.append(p)
    area_=lambda q:sum(u[0]*v[1]-v[0]*u[1] for u,v in zip(q,q[1:]+q[:1]))
    big=max(cs,key=lambda q:abs(area_(q)));sg=area_(big)>0
    g=unary_union([Polygon(q).buffer(0) for q in cs if (area_(q)>0)==sg])
    for q in cs:
        if (area_(q)>0)!=sg:g=g.difference(Polygon(q).buffer(0))
    x0,y0,x1,y1=g.bounds;return scale(translate(g,-(x0+x1)/2,-(y0+y1)/2),1/(y1-y0),1/(y1-y0),origin=(0,0))
def title(y,col,w=6.3,sy=1.13):
    from shapely.affinity import rotate
    FAT=.032;top,bot=col
    G=[glyph(c) for c in '한땅한땅'];gap=.13;W=sum(g.bounds[2]-g.bounds[0] for g in G)+gap*3;k=w/W;x=-w/2;L=[]
    for n,g in enumerate(G):
        gw=(g.bounds[2]-g.bounds[0])*k;L.append(translate(rotate(scale(g,k,k*sy,origin=(0,0)),[2,-2,2,-2][n],origin=(0,0)),x+gw/2,y+(.05 if n%2 else -.04)));x+=gw+gap*k
    slab(unary_union([Polygon(p.exterior) for p in polys(unary_union([rnd(g.buffer(.2),.08) for g in L]).buffer(.12).buffer(-.12))]),.01,.34,bot,.1)
    for g in L:slab(g.buffer(FAT,join_style=1),.3,.6,top,.07)
