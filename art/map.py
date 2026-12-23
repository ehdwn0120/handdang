# 앱 안 점토 지도: python map.py <경계.json> <출력 이름> <가로 픽셀> <샘플>
# 다섯째 값(생략 가능): 기울기,땅 높이,모서리 둥글기,경계 펴기,주변 빛,주 조명,조명 크기
# <이름>.webp = 색 없는 점토 그림, <이름>-id.png = 픽셀마다 몇 번째 지역인지, <이름>.json = 지도 위 네 귀퉁이와 지역 코드
from lib import *
import os,subprocess
from shapely.affinity import affine_transform
src,out,w,sm=sys.argv[1],os.path.abspath(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4])
A_=[float(x) for x in (sys.argv[5] if len(sys.argv)>5 else '16,.34,.075,.15,.75,1050,9').split(',')];T=math.radians(A_[0]);TOP=A_[1];BEV=A_[2];SM=A_[3]  # 카메라 기울기, 땅 높이
my=lambda la:math.log(math.tan(math.pi/4+math.radians(la)/2))
F=[(f['properties']['code'],shape(f['geometry']).buffer(0)) for f in json.load(open(src))['features']]
from shapely.ops import transform
F=[(c,transform(lambda x,y:([math.radians(a) for a in x],[my(b) for b in y]),g)) for c,g in F]
B=unary_union([g for _,g in F]).bounds
main=max(polys(unary_union([g.buffer(1e-5) for _,g in F])),key=lambda p:p.area).bounds
k=9/max(main[2]-main[0],main[3]-main[1]);ox,oy=(B[0]+B[2])/2,(B[1]+B[3])/2
F=[(c,affine_transform(g,[k,0,0,k,-ox*k,-oy*k])) for c,g in F]

# 이웃한 땅이 같은 선을 나눠 갖게 한 채로 경계를 매끈한 곡선으로
import shapely
from shapely.ops import linemerge,polygonize
from shapely.geometry import LineString,GeometryCollection
gs=list(shapely.coverage_simplify([g for _,g in F],SM))
def lines(g):return [g] if g.geom_type=='LineString' else [l for l in getattr(g,'geoms',[]) if l.geom_type=='LineString']
net=linemerge(unary_union([g.boundary for g in gs]))
def curve(l):
    p=list(l.coords);closed=p[0]==p[-1]
    for _ in range(4):
        q=[(tuple(.75*a+.25*b for a,b in zip(u,v)),tuple(.25*a+.75*b for a,b in zip(u,v))) for u,v in zip(p,p[1:])];q=[x for y in q for x in y]
        p=q+[q[0]] if closed else [p[0]]+q[1:-1]+[p[-1]]
    return LineString(p)
cells=list(polygonize(unary_union([curve(l) for l in lines(net)])))
own=[[] for _ in F]
for c in cells:
    a=[c.intersection(g).area for g in gs];i=max(range(len(a)),key=lambda j:a[j])
    if a[i]>c.area*.4:own[i].append(c)
F=[(c,unary_union(o)) for (c,_),o in zip(F,own)]
print('빈 지역',[c for c,g in F if g.is_empty])
land=unary_union([g for _,g in F])
slab(unary_union([rnd(p.buffer(.09),.09) for p in polys(land)]),0,.12,'#ffffff',.05)
S.render.film_transparent=True
ids=[]
for i,(c,g) in enumerate(F):
    for p in polys(g):
        if p.area<.0015:continue   # 점처럼 작은 섬은 흰 받침만
        r=min(BEV/.88,math.sqrt(p.area)*.2)   # 둥글기: 땅이 작거나 가늘면 줄임 (모양이 85%는 남게)
        while True:
            q=rnd(p.buffer(-.014),r)
            if q.area>p.buffer(-.014).area*.85 or r<.006:break
            r*=.75
        for q in polys(q):
            e=r*.88;top=.1+max(e*2.1,(TOP-.1)*min(1,.3+q.area*2.5))   # 작은 땅은 낮게
            ids.append((slab(q,.08,top,'#dddddd',e,name='R'),i))
bpy.ops.mesh.primitive_plane_add(size=60,location=(0,0,0));sea=bpy.context.object;sea.is_shadow_catcher=True
area((-7,-3,13),A_[6],A_[5],'#fffaf2',(0,0,0));area((9,-7,8),8,280,'#e4f3ff')
W_=(B[2]-B[0])*k+1.0;H_=((B[3]-B[1])*k+1.2)*math.cos(T);h=round(w*H_/W_)
render(out+'.png',w,h,(0,-20*math.sin(T),20*math.cos(T)),(0,0,0),max(W_,H_),'#eef6ff',float(A_[4]),sm)
# 구역표
sea.hide_render=True
def flat(v):
    m=bpy.data.materials.new('f');m.use_nodes=True;n=m.node_tree;n.nodes.clear();e=n.nodes.new('ShaderNodeEmission');o=n.nodes.new('ShaderNodeOutputMaterial');x=v/255;e.inputs[0].default_value=((x/12.92 if x<=.04045 else((x+.055)/1.055)**2.4,)*3)+(1,);n.links.new(e.outputs[0],o.inputs[0]);return m
FL=[flat((i+1)*4) for i in range(len(F))];Z0=flat(0)
for o in C.objects:
    if o.type=='CURVE':o.data.materials.clear();o.data.materials.append(Z0)
for o,i in ids:o.data.materials[0]=FL[i]
S.cycles.samples=1;S.cycles.use_denoising=False;S.cycles.pixel_filter_type='BOX';S.cycles.filter_width=.01;S.render.filepath=out+'-raw.png';bpy.ops.render.render(write_still=True)
# 네 귀퉁이 (땅 윗면 기준)
inv=lambda x,y:(math.degrees(x/k+ox),math.degrees(2*math.atan(math.exp(y/k+oy))-math.pi/2))
dy=TOP*math.tan(T);hy=W_*h/w/2/math.cos(T)
x0,x1,y0,y1=-W_/2,W_/2,-hy-dy,hy-dy
json.dump({'at':[[round(v,5) for v in inv(*p)] for p in((x0,y1),(x1,y1),(x1,y0),(x0,y0))],'codes':[c for c,_ in F]},open(out+'.json','w'))
from PIL import Image
import numpy as np
a=np.asarray(Image.open(out+'.png').convert('RGBA')).astype(float);d=np.asarray(Image.open(out+'-raw.png').convert('RGBA'))
idm=np.where(d[...,3]>127,np.round(d[...,0]/4),0).astype('uint8')
print('ids',sorted(set(idm.ravel())),'크기',a.shape,'윗면 밝기',np.percentile(a[idm>0][:,:3],[5,50,95],axis=0).round())
g=idm>0;a[g,:3]=np.clip(a[g][:,:3]*(240/np.median(a[g][:,:3])),0,255)   # 땅 윗면 밝기를 240으로 맞춤
sh=(d[...,3]<128);l=a[...,:3].mean(-1)/255   # 바다 위 그림자는 남색으로
for c,v in enumerate((110,165,205)):a[...,c]=np.where(sh,v+(255-v)*l,a[...,c])
Image.fromarray(a.astype('uint8')).save(out+'.webp',quality=86,method=6);Image.fromarray(idm).save(out+'-id.png',optimize=True)
os.remove(out+'-raw.png')
