# 고양이 몸 개그: python pose.py <이름> <출력.png> <픽셀> [샘플]
from cat import *
import sys
P=math.pi;co,si=math.cos,math.sin
def ring(z,R,r,col,sq=1,y=0,n=24,col2=None):   # 도넛. col2면 줄무늬
    bpy.ops.mesh.primitive_torus_add(major_radius=R,minor_radius=r,major_segments=96,minor_segments=24,location=(0,y,z));o=bpy.context.object;o.scale=(1,sq,1);smooth(o)
    if not col2:o.data.materials.append(mat(col));return o
    o.data.materials.append(mat(col));o.data.materials.append(mat(col2))
    for p in o.data.polygons:p.material_index=int((math.atan2(p.center.y,p.center.x)+P)/(2*P)*8)%2
    return o
def cone(loc,r1,r2,h,col,v=64):
    bpy.ops.mesh.primitive_cone_add(vertices=v,radius1=r1,radius2=r2,depth=h,location=(loc[0],loc[1],loc[2]+h/2));o=bpy.context.object;b=o.modifiers.new('b','BEVEL');b.width=.05;b.segments=4;o.data.materials.append(mat(col))
    if v>8:
        for p in o.data.polygons:p.use_smooth=len(p.vertices)==4
    return o
def box(loc,sc,col,rot=(0,0,0),bev=.05):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc,rotation=rot);o=bpy.context.object;o.scale=sc;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);b=o.modifiers.new('b','BEVEL');b.width=bev;b.segments=4;o.data.materials.append(mat(col));return o
def drop(x,z,s=1,y=-.9):ball((x,y,z),(.05*s,.04*s,.09*s),'#7cc4ee',.2)
def star(x,z,s=.1,col='#ffd672',y=-.6):
    v=[(x+(s if i%2==0 else s*.45)*si(i*P/5),y,z+(s if i%2==0 else s*.45)*co(i*P/5)) for i in range(10)];o=mesh(v,[tuple(range(10))],col);m=o.modifiers.new('s','SOLIDIFY');m.thickness=.06
def fish(loc,sc,col='#8fc7ea',rot=0):
    def f():
        ball((0,0,0),(.75,.2,.33),col);ball((0,-.03,-.09),(.62,.19,.22),'#fffaf2')
        o=mesh([(.6,0,0),(1.05,0,.34),(.93,0,0),(1.05,0,-.34)],[(0,1,2),(0,2,3)],col);m=o.modifiers.new('s','SOLIDIFY');m.thickness=.12;m.offset=0
        for q in(-1,1):
            d=.05*q;tube([(-.52-.05,-.19,.09-.05*q),(-.52+.05,-.19,.09+.05*q)],.018,'#2b3a4a')
    return grp(newobjs(f),loc,sc,0,(0,rot))
name,out,px=sys.argv[1],sys.argv[2],int(sys.argv[3]);sm=int(sys.argv[4]) if len(sys.argv)>4 else 12
S.render.film_transparent=True;M='#7fd9bd';R='#ff7a6b';W_='#fffaf2'
up=lambda s,x=.85,z=1.55:[(.33*s,-.1,.95),(.62*s,-.2,1.1),(x*s,-.25,z)]          # 냥이 팔 들기
nup=lambda s,x=1.25,z=1.35:[(.7*s,-.15,.92),(1.0*s,-.3,1.05),(x*s,-.35,z)]      # 나비 팔 들기
def swim():
    cat('nabi',(0,0,0),1,0,mood='wow',arms=[nup(-1),nup(1)]);ring(.62,.98,.27,R,.92,-.03,col2='#ffffff')
    for s in(-1,1):ball((.36*s,-.82,1.68),(.27,.08,.2),'#2b3a4a',.12,(0,0,.4*s))
    tube([(-.15,-.88,1.72),(0,-.9,1.74),(.15,-.88,1.72)],.035,'#2b3a4a');ball((0,.0,.12),(1.7,1.0,.14),'#8fd0f0',.2)
    for x,z in((-1.5,.6),(1.55,.75),(-1.35,.95)):drop(x,z,1.4)
def run():
    cat('nyang',(0,0,.25),1,0,(0,.3),mood='wow',arms=[[(-.33,-.1,.95),(-.7,-.1,1.05),(-1.0,-.1,.85)],[(.33,-.1,.95),(.7,-.3,1.05),(.95,-.35,1.4)]])
    ball((-.42,.42,1.15),(.36,.26,.45),M);
    for x,z,r in((-.95,.15,.2),(-1.25,.28,.15),(-1.45,.12,.11)):ball((x,.1,z),r,'#ffffff',.8)
    for x,z in((-.55,2.75),(-.8,2.45)):drop(x,z,1.5,-.3)
def eat():
    cat('nabi',(0,0,0),1,0,mood='joy',arms=[[(-.72,-.2,.92),(-.85,-.7,1.0),(-.62,-1.0,1.12)],[(.72,-.2,.92),(.85,-.7,1.0),(.62,-1.0,1.12)]]);fish((0,-1.05,1.2),1.15)
    for x,z in((-1.2,2.0),(1.25,2.15)):star(x,z,.16)
def plane():
    cat('nyang',(0,.25,.2),1,0,(0,-.12),mood='joy',arms=[up(-1,1.05,1.35),up(1,1.05,1.35)])
    v=[(-1.6,-.2,.55),(1.6,-.2,.55),(0,-1.5,.35),(0,.3,.15),(-.12,.2,.62),(.12,.2,.62)];o=mesh(v,[(0,2,4),(5,2,1),(4,2,3),(3,2,5)],'#ffffff');o.data.materials[0]=mat('#ffffff',.8,0,0);m=o.modifiers.new('s','SOLIDIFY');m.thickness=.05
    for x,z,r in((-1.35,.05,.26),(-1.0,.0,.32),(-.6,-.02,.24),(.9,.0,.28),(1.25,.05,.22)):ball((x,.4,z),r,'#ffffff',.8)
    tube([(-.55,.1,1.05),(-.9,.35,1.0),(-1.35,.45,1.2)],.09,R)
def photo():
    cat('nyang',(0,0,0),1,0,(0,.14),mood='wink',arms=[[(-.33,-.1,.95),(-.6,-.5,1.0),(-.42,-.95,1.12)],[(.33,-.1,.95),(.6,-.5,1.0),(.42,-.95,1.12)]])
    box((.18,-1.0,1.12),(.72,.26,.46),'#3f4d5c');box((.03,-1.0,1.38),(.24,.2,.12),'#3f4d5c');ball((.18,-1.16,1.12),(.18,.12,.18),W_);ball((.18,-1.25,1.12),(.12,.07,.12),'#7cc4ee',.1);ball((.42,-1.15,1.26),.04,R)
    for x,z,s in((1.0,1.75,.2),(1.25,1.4,.13)):star(x,z,s,'#fff1b8',-1)
def hike():
    cone((0,-.05,0),1.5,.18,1.25,M);cone((0,-.05,.78),.62,.16,.5,'#ffffff')
    cat('nyang',(0,.1,1.05),.8,0,(0,.1),mood='joy',arms=[up(-1,.95,1.6),up(1,.95,1.6)],wave=False);flag((.95,-.05,1.0),.6,R,h=2.3)
def spa():
    cat('nabi',(0,.1,.1),1,0,mood='sleep',arms=[[(-.72,-.2,1.0),(-.9,-.65,1.02),(-.75,-.95,.98)],[(.72,-.2,1.0),(.9,-.65,1.02),(.75,-.95,.98)]])
    cone((0,-.05,0),1.12,1.28,.92,'#d9a673')
    for z in(.22,.68):ring(z,1.17+z*.14,.05,'#8a6242',1,-.05)
    box((0,-.05,2.36),(.75,.55,.14),'#ffffff',bev=.06);box((0,-.05,2.49),(.7,.5,.12),M,bev=.05)
    for x in(-.95,0,1.0):tube([(x,-.3,2.75-abs(x)*.25),(x+.12,-.3,2.9-abs(x)*.25),(x-.05,-.3,3.05-abs(x)*.25),(x+.08,-.3,3.2-abs(x)*.25)],.035,'#ffffff')
def boxed():
    cat('nabi',(0,0,-.35),1,0,mood='',arms=[[(-.5,-.5,1.15),(-.5,-.9,1.12),(-.5,-1.02,.92)],[(.5,-.5,1.15),(.5,-.9,1.12),(.5,-1.02,.92)]])
    for y,sx in((-.92,2.1),(.75,2.1)):box((0,y,.45),(sx,.09,.95),'#d9a673')
    for x in(-1.02,1.02):box((x,-.08,.45),(.09,1.7,.95),'#cf9b68')
    for s in(-1,1):box((1.28*s,-.1,.86),(.6,1.5,.07),'#e3b484',(0,.5*s,0))
    v=heart();o=mesh([(x*.2,-.985,z*.2+.42) for x,z in v],[tuple(range(len(v)))],R)
def flat():
    cat('nyang',(-.9,0,.5),1,0,(0,P/2),mood='sleep',arms=[[(-.33,-.1,.95),(-.7,-.1,1.0),(-.95,-.1,1.25)],[(.33,-.1,.95),(.55,-.4,.9),(.5,-.5,.6)]])
    ball((0,.2,-.12),(1.9,.9,.12),'#ffffff',.8)
    for x,z,s in((.75,1.45,.3),(1.1,1.75,.42),(1.55,2.1,.56)):
        o=letter('z',x,z,-.5,s,'#7cb8dc');o.location=(x,-.5,z);o.rotation_euler=(P/2,0,0)
def flip():
    cat('nabi',(0,0,2.45),1,0,(0,P+.12),mood='wow',arms=[[(-.72,-.2,1.0),(-1.05,-.2,1.5),(-1.0,-.25,2.35)],[(.72,-.2,1.0),(1.05,-.2,1.5),(1.0,-.25,2.35)]])
    for x,z in((-1.5,1.3),(1.5,1.5)):drop(x,z,1.5)
def crown():
    cat('nabi',(0,0,0),1,0,mood='',wave=False)
    n=48;v=[];f=[]
    for i in range(n):
        a=2*P*i/n;h=.5 if 0 else .22+.26*abs(((i/n*6)%1)*2-1);v+= [(.5*co(a),.45*si(a),2.22),(.56*co(a),.5*si(a),2.25+h)]
    for i in range(n):f.append((2*i,2*((i+1)%n),2*((i+1)%n)+1,2*i+1))
    o=mesh(v,f,'#ffd672');m=o.modifiers.new('s','SOLIDIFY');m.thickness=.07
    ball((0,-.5,2.42),(.09,.05,.09),R)
    o=ball((0,.42,.75),(1.15,.35,.95),R);ring(1.08,.72,.13,'#ffffff',.85,0)
def snow():
    cat('nyang',(0,0,0),1,0,mood='wow',arms=[up(-1,.95,1.45),up(1,.95,1.45)]);ball((0,-.05,.38),(1.15,.9,.62),'#ffffff',.8);ball((-.75,-.2,.2),(.6,.55,.36),'#ffffff',.8);ball((.8,-.2,.18),(.6,.55,.34),'#ffffff',.8)
    ball((0,0,2.1),(.6,.56,.42),R);ring(2.05,.58,.12,'#ffffff',.93,-.02);ball((0,0,2.58),.17,'#ffffff',.8);ball((.12,-.45,1.02),(.42,.2,.13),M);
    for x,z in((-1.15,2.4),(1.1,2.55),(1.3,1.9),(-1.35,1.8)):ball((x,-.3,z),.075,'#ffffff',.8)
def mug():
    cat('nyang',(0,0,.18),1,0,mood='joy',arms=[[(-.4,-.4,1.12),(-.5,-.8,1.18),(-.5,-.98,1.0)],[(.4,-.4,1.12),(.5,-.8,1.18),(.5,-.98,1.0)]])
    cone((0,-.02,0),.82,.96,1.05,'#ffffff');ring(1.05,.92,.06,'#ffffff',1,-.02);tube([(.88,0,.85),(1.4,0,.88),(1.42,0,.35),(.82,0,.25)],.1,'#ffffff')
    v=heart();mesh([(x*.24,-.985+.02*abs(x),z*.24+.45) for x,z in v],[tuple(range(len(v)))],M)
    for x in(-.95,1.05):tube([(x,-.2,1.6),(x+.1,-.2,1.75),(x-.05,-.2,1.9),(x+.06,-.2,2.05)],.035,'#ffffff')
def book():
    cat('nabi',(0,0,0),1,0,mood='',arms=[[(-.72,-.2,.92),(-.95,-.75,.75),(-.72,-1.12,.72)],[(.72,-.2,.92),(.95,-.75,.75),(.72,-1.12,.72)]])
    for s in(-1,1):box((.4*s,-1.12,.72),(.8,.07,.78),R,(0,0,-.3*s),.03);box((.39*s,-1.05,.76),(.72,.06,.72),'#ffffff',(0,0,-.3*s),.02)
    for s in(-1,1):o=ring(0,.27,.035,'#ffd672');o.location=(.37*s,-.86,1.68);o.rotation_euler=(P/2,0,.38*s)
    tube([(-.1,-.95,1.7),(0,-.96,1.73),(.1,-.95,1.7)],.03,'#ffd672')
def jump():
    cat('nyang',(0,0,.55),1,0,(0,-.2),mood='joy',arms=[up(-1,1.0,1.55),up(1,1.0,1.4)]);flag((.85,-.35,1.0),.85,R,h=2.4)
    ball((0,.1,0),(.7,.4,.05),'#a9d3ea',.8)
    for x,z,s in((-1.25,2.1,.17),(-1.1,.7,.12),(.95,.5,.13)):star(x,z,s)
def bags():
    cat('nyang',(0,0,0),1,0,mood='wow',arms=[up(-1,.78,2.0),up(1,.78,2.0)])
    for i,(x,w,h,c) in enumerate(((0,1.25,.42,'#e3b484'),(.1,1.0,.38,M),(-.06,.8,.34,R))):
        z=2.62+[0,.42,.8][i];box((x,-.05,z),(w,.75,h),c,(0,[.04,-.1,.13][i],0));box((x,-.05,z),(.12,.77,h+.02),'#ffffff',(0,[.04,-.1,.13][i],0),.01)
    fish((.05,-.05,3.62),.5,rot=-.15)
    for x,z in((-1.0,2.3),(1.05,2.2)):drop(x,z,1.5,-.3)
def pair():
    cat('nyang',(-.72,0,0),1.05,.12,(0,.16),mood='joy',arms=[up(-1,.85,1.5),[(.33,-.1,.95),(.7,-.5,.95),(1.0,-.7,1.05)]]);cat('nabi',(.95,.1,0),1,-.1,mood='wow',arms=[[(-.72,-.2,.9),(-.8,-.6,.7),(-.55,-.8,.6)],nup(1)])
    v=heart();o=mesh([(x*.26-.05,-.4,z*.26+2.75) for x,z in v],[tuple(range(len(v)))],R);m=o.modifiers.new('s','SOLIDIFY');m.thickness=.12
def party():
    cat('nyang',(0,0,0),1,0,(0,-.1),mood='joy',arms=[up(-1),up(1)]);cone((.02,0,2.18),.33,.02,.72,M);ball((.02,0,2.93),.12,'#ffffff',.8)
    cols=[R,'#ffd672',M,'#7cc4ee']
    for i in range(16):
        a=i*2.4;ball((1.15*co(a)*(.75+.03*i),-.3,1.7+1.15*si(a)),(.05,.03,.075),cols[i%4],.5,(0,a,0))
def lost():
    cat('nabi',(0,0,0),1,0,(0,.1),mood='wow',arms=[[(-.72,-.2,.92),(-1.1,-.75,.9),(-1.0,-1.1,.85)],[(.72,-.2,.92),(1.1,-.75,.9),(1.0,-1.1,.85)]])
    for i in range(4):box((-.75+.5*i,-1.1,.72),(.52,.05,.95),'#ffffff' if i%2 else '#e9f7f2',(0,0,.3*(1 if i%2 else -1)),.015)
    tube([(-.7,-1.22,.5),(-.3,-1.22,.95),(.2,-1.22,.6),(.55,-1.22,.95)],.03,M);ball((.55,-1.25,.98),(.1,.06,.1),R)
    o=letter('?',1.2,2.6,0,.95,R);o.location=(1.35,-.3,2.25);o.rotation_euler=(P/2,.2,0)
globals()[name]()
bpy.context.view_layer.update()
dg=bpy.context.evaluated_depsgraph_get();pts=[]
cam=Vector((0,-12,5.0));at=Vector((0,0,1.0));q=(at-cam).to_track_quat('-Z','Y');X,Y=q@Vector((1,0,0)),q@Vector((0,1,0))
for o in bpy.data.objects:
    if o.type in('MESH','CURVE','FONT'):
        e=o.evaluated_get(dg);pts+=[(p.dot(X),p.dot(Y)) for p in (e.matrix_world@Vector(b) for b in e.bound_box)]
x0,x1=min(p[0] for p in pts),max(p[0] for p in pts);y0,y1=min(p[1] for p in pts),max(p[1] for p in pts)
v=max(x1-x0,y1-y0)*1.0;c=X*((x0+x1)/2)+Y*((y0+y1)/2)
area((-6,-6,11),6,1250,'#fff8ee',(0,0,1));area((8,-6,6),8,330,'#dff1ff',(0,0,1))
d=(cam-at).normalized();render(out,px,px,tuple(c+d*13),tuple(c),v,'#eef8ff',.75,sm)
