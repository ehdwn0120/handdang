import bpy,math,json,sys
from mathutils import Vector
from shapely.geometry import Polygon,MultiPolygon,shape
from shapely.ops import unary_union
def lin(h):
    h=h.lstrip('#');c=[int(h[i:i+2],16)/255 for i in(0,2,4)]
    return tuple(x/12.92 if x<=.04045 else((x+.055)/1.055)**2.4 for x in c)+(1,)
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene;C=S.collection
_m={}
def mat(h,rough=.42,coat=.25,sss=.12):
    k=(h,rough,coat)
    if k in _m:return _m[k]
    m=bpy.data.materials.new(h);m.use_nodes=True;b=m.node_tree.nodes['Principled BSDF'].inputs
    b['Base Color'].default_value=lin(h);b['Roughness'].default_value=rough
    b['Coat Weight'].default_value=coat;b['Coat Roughness'].default_value=.3
    b['Subsurface Weight'].default_value=sss;b['Subsurface Radius'].default_value=(.12,.08,.06);b['Subsurface Scale'].default_value=.5
    _m[k]=m;return m
def polys(g):return [g] if isinstance(g,Polygon) else [p for p in getattr(g,'geoms',[]) if isinstance(p,Polygon)]
def rnd(g,r):  # 모서리 둥글게
    return g.buffer(-r,quad_segs=10).buffer(2*r,quad_segs=10).buffer(-r,quad_segs=10)
def slab(g,z0,z1,col,bev=.06,loc=(0,0),name='slab'):   # 둥근 모서리 판
    cu=bpy.data.curves.new(name,'CURVE');cu.dimensions='2D';cu.fill_mode='BOTH'
    bev=min(bev,(z1-z0)/2*.98)
    for p in polys(g.buffer(-bev).simplify(min(.005,bev*.08))):
        for r in [p.exterior,*p.interiors]:
            pts=list(r.coords)[:-1]
            if len(pts)<3:continue
            s=cu.splines.new('POLY');s.points.add(len(pts)-1);s.use_cyclic_u=True
            for q,(x,y) in zip(s.points,pts):q.co=(x,y,0,1)
    cu.extrude=(z1-z0)/2-bev;cu.bevel_depth=bev;cu.bevel_resolution=5
    o=bpy.data.objects.new(name,cu);o.location=(loc[0],loc[1],(z0+z1)/2);C.objects.link(o);cu.materials.append(mat(col))
    return o
def smooth(o):
    for p in o.data.polygons:p.use_smooth=True
def ball(loc,sc,col,rough=.42,rot=(0,0,0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=28,location=loc,rotation=rot);o=bpy.context.object;o.scale=sc if hasattr(sc,'__len__') else (sc,)*3
    smooth(o);o.data.materials.append(mat(col,rough));return o
def tube(pts,r,col,rough=.4):
    cu=bpy.data.curves.new('t','CURVE');cu.dimensions='3D';s=cu.splines.new('BEZIER' if len(pts)>2 else 'POLY')
    if len(pts)>2:
        s.bezier_points.add(len(pts)-1)
        for b,p in zip(s.bezier_points,pts):b.co=p;b.handle_left_type=b.handle_right_type='AUTO'
    else:
        s.points.add(1)
        for b,p in zip(s.points,pts):b.co=(*p,1)
    cu.bevel_depth=r;cu.bevel_resolution=8;cu.resolution_u=20;o=bpy.data.objects.new('t',cu);C.objects.link(o);cu.materials.append(mat(col,rough))
    ball(pts[0],r,col,rough);ball(pts[-1],r,col,rough);return o
def mesh(v,f,col):
    m=bpy.data.meshes.new('m');m.from_pydata(v,[],f);o=bpy.data.objects.new('m',m);C.objects.link(o);m.materials.append(mat(col));smooth(o);return o
def grp(objs,loc,sc,rot=0,tilt=(0,0)):
    e=bpy.data.objects.new('e',None);C.objects.link(e)
    for o in objs:
        if o.parent is None:o.parent=e
    e.location=loc;e.scale=(sc,)*3;e.rotation_euler=(tilt[0],tilt[1],rot);return e
def newobjs(fn):
    a=set(bpy.data.objects);fn();return [o for o in bpy.data.objects if o not in a]
def heart(n=60):
    p=[]
    for i in range(n):
        t=2*math.pi*i/n;p.append((16*math.sin(t)**3/17,(13*math.cos(t)-5*math.cos(2*t)-2*math.cos(3*t)-math.cos(4*t))/17))
    return p
def flag(loc,sc,col='#ff6f7d',pole='#fff6e4',ang=0,h=2.6,hrt=True,tilt=0):
    W,H=1.55,1.0;wv=lambda x:.13*math.sin(x*4.0)*min(1,x*2)
    def f():
        tube([(0,0,0),(0,0,h)],.075,pole);ball((0,0,h+.08),.135,'#fff6e4')
        n,k=40,18;v=[];q=[]
        for i in range(n+1):
            for j in range(k+1):
                u=i/n;w=j/k;x=u*W-(.24*(1-abs(2*w-1)) *u**6);z=h-.12-H*w-.05*math.sin(u*5)
                v.append((x,wv(x),z))
        for i in range(n):
            for j in range(k):a=i*(k+1)+j;q.append((a,a+1,a+k+2,a+k+1))
        o=mesh(v,q,col);s=o.modifiers.new('s','SOLIDIFY');s.thickness=.13;s.offset=0
        b=o.modifiers.new('b','BEVEL');b.width=.06;b.segments=5;b.limit_method='ANGLE'
        if hrt:
            for sd in(-1,1):
                pts=heart();cx,cz,r=.72,h-.62,.27;v=[(cx,wv(cx)+sd*.11,cz)]
                rings=[(.5,.115),(.85,.105),(1,.07),(1,.0)]
                for k2,d in rings:
                    for a,b2 in pts:x=cx+a*r*k2;v.append((x,wv(x)+sd*d,cz+b2*r*k2))
                n=len(pts);q=[(0,1+i,1+(i+1)%n) for i in range(n)]
                for l in range(3):
                    for i in range(n):q.append((1+l*n+i,1+(l+1)*n+i,1+(l+1)*n+(i+1)%n,1+l*n+(i+1)%n))
                mesh(v,q,'#ffffff')
    return grp(newobjs(f),loc,sc,ang,(tilt,0))
def tree(loc,sc,col='#7ed3a4'):
    return grp(newobjs(lambda:(tube([(0,0,0),(0,0,.5)],.08,'#c98f62'),ball((0,0,.85),(.42,.42,.5),col),ball((.22,-.1,.6),(.27,.27,.27),col))),loc,sc)
def cloud(loc,sc):
    return grp(newobjs(lambda:[ball(p,r,'#ffffff',.6) for p,r in [((-.55,0,0),.36),((0,0,.16),.52),((.55,0,.02),.4),((.15,-.2,-.05),.4)]]),loc,sc)
def nut(loc,sc,ang=0,hat='#ff8fa8',wave=True,hold=None,tilt=(0,0)):   # 땅콩이 (앞 = -y)
    def f():
        mb=bpy.data.metaballs.new('n');mb.resolution=.05;mb.render_resolution=.035;mb.threshold=.3
        ob=bpy.data.objects.new('n',mb);C.objects.link(ob)
        for z,r in [(.62,1.16),(1.12,.5),(1.7,1.04)]:
            e=mb.elements.new();e.co=(0,0,z);e.radius=r
        bpy.context.view_layer.update();dg=bpy.context.evaluated_depsgraph_get()
        me=bpy.data.meshes.new_from_object(ob.evaluated_get(dg));bpy.data.objects.remove(ob)
        o=bpy.data.objects.new('body',me);C.objects.link(o);me.materials.clear();me.materials.append(mat('#f6c78a'));smooth(o)
        bpy.context.view_layer.update();dg=bpy.context.evaluated_depsgraph_get()
        def hit(x,z):
            r=o.ray_cast(Vector((x,-4,z)),Vector((0,1,0)));return r[1].y if r[0] else -.6
        zf=1.66
        for s in(-1,1):
            x=.27*s;y=hit(x,zf);ball((x,y-.0,zf),(.1,.06,.125),'#4a3b52',.15);ball((x+.03,y-.055,zf+.05),(.033,.02,.036),'#ffffff',.2)
            x=.45*s;y=hit(x,zf-.2);ball((x,y+.01,zf-.2),(.115,.05,.075),'#ff9fae',.6,(0,0,.45*s))
        ym=hit(0,zf-.2);ball((0,ym+.005,zf-.2),(.115,.05,.1),'#a8434f',.4);ball((0,ym-.03,zf-.245),(.07,.03,.045),'#ff8fa0',.4)
        for x,z in [(-.25,.62),(.3,.8),(.06,.42),(-.42,.95),(.45,.5)]:   # 땅콩 껍질 무늬
            y=hit(x,z);ball((x,y+.012,z),(.05,.025,.085),'#e0a765',.6)
        for s in(-1,1):ball((.27*s,-.12,.06),(.2,.27,.14),'#dd9b5c')
        a=[(-.56,-.05,.95),(-.86,-.1,1.12),(-.98,-.12,1.45)] if wave else [(-.56,-.05,.95),(-.84,-.15,.78),(-.86,-.25,.6)]
        tube(a,.12,'#f6c78a');tube([(.56,-.05,.92),(.8,-.2,.86),(.98,-.3,1.0)],.12,'#f6c78a')
        if hat:
            g=ball((0,0,2.02),(.6,.6,.47),hat);tube([(.6*math.cos(t),.6*math.sin(t),2.0) for t in [math.pi*.5+i*math.pi/6 for i in range(13)]],.115,'#ffffff');ball((0,0,2.55),.16,'#ffffff',.7)
        if hold:flag((1.0,-.32,.3),.95,hold,ang=.0,h=2.5)
    return grp(newobjs(f),loc,sc,ang,tilt)
def area(loc,size,power,col='#ffffff',at=(0,0,0)):
    l=bpy.data.lights.new('l','AREA');l.size=size;l.energy=power;l.color=lin(col)[:3];o=bpy.data.objects.new('l',l);C.objects.link(o);o.location=loc
    o.rotation_euler=(Vector(at)-Vector(loc)).to_track_quat('-Z','Y').to_euler();return o
def render(out,w,h,cam,at,ortho,world='#ffffff',ws=.75,samples=96,shift=(0,0)):
    c=bpy.data.cameras.new('c');c.type='ORTHO';c.ortho_scale=ortho;c.shift_x,c.shift_y=shift;o=bpy.data.objects.new('c',c);C.objects.link(o);o.location=cam
    o.rotation_euler=(Vector(at)-Vector(cam)).to_track_quat('-Z','Y').to_euler();S.camera=o;c.clip_end=200
    W=bpy.data.worlds.new('w');S.world=W;W.use_nodes=True;b=W.node_tree.nodes['Background'].inputs;b[0].default_value=lin(world);b[1].default_value=ws
    r=S.render;r.engine='CYCLES';S.cycles.device='CPU';S.cycles.samples=samples;S.cycles.use_denoising=True;S.cycles.denoiser='OPENIMAGEDENOISE';S.cycles.max_bounces=6
    r.resolution_x=w;r.resolution_y=h;import os;r.filepath=os.path.abspath(out);S.view_settings.view_transform='Standard';S.view_settings.look='None'
    bpy.ops.render.render(write_still=True)

def roller(loc,sc,ang,col='#ff9fb5'):
    def f():
        tube([(-.62,0,.3),(.62,0,.3)],.27,col);tube([(-.72,0,.3),(-.62,0,.3)],.12,'#fff6e4')
        tube([(.7,0,.3),(.98,0,.34),(1.0,-.3,.62),(.5,-.5,.8),(0,-.6,.88)],.055,'#e9dcc8');tube([(0,-.6,.88),(0,-1.25,1.3)],.13,'#fff6e4')
    return grp(newobjs(f),loc,sc,ang)

def letter(ch,x,y,z,size,col):
    c=bpy.data.curves.new('L','FONT');c.body=ch;c.font=bpy.data.fonts.load(__import__('os').path.abspath('Jua.ttf'),check_existing=True);c.size=size;c.align_x='CENTER';c.align_y='CENTER';c.extrude=.05;c.bevel_depth=.014;c.offset=-.012;c.bevel_resolution=4
    o=bpy.data.objects.new('L',c);C.objects.link(o);c.materials.append(mat(col));bpy.context.view_layer.update();b=[Vector(p) for p in o.bound_box];mx=(min(p.x for p in b)+max(p.x for p in b))/2;my=(min(p.y for p in b)+max(p.y for p in b))/2;o.location=(x-mx,y-my,z);return o

PALS={ # 바다, 안 간 땅, 간 땅, 포인트, 글자, 나무
'A':dict(sea='#d9f1ea',base='#fffaf0',off='#f3e6cf',on='#8fd6bb',pt='#ff7a6b',tree='#54b893'),
'B':dict(sea='#cfe8f8',base='#fffdf7',off='#f5e9d3',on='#ffd672',pt='#ff7a6b',tree='#f3b93a'),
'C':dict(sea='#fdeedd',base='#ffffff',off='#f4e6d6',on='#ffae9f',pt='#2f9e8f',tree='#ff8a78'),
'M':dict(sea='#cfe8f8',base='#ffffff',off='#eef3f4',on='#7fd9bd',pt='#ff7a6b',tree='#45b795')}   # 지금 쓰는 색: 민트
