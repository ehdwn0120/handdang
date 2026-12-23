from lib import *
import lib
def ss(a,b,x):t=max(0,min(1,(x-a)/(b-a)));return t*t*(3-2*t)
def mix(a,b,t):return tuple(x*(1-t)+y*t for x,y in zip(a,b))
def vmat():
    if 'vc' in lib._m:return lib._m['vc']
    m=mat('#fefefe',.5,.15).copy();lib._m['vc']=m;n=m.node_tree;a=n.nodes.new('ShaderNodeVertexColor');a.layer_name='c'
    n.links.new(a.outputs[0],n.nodes['Principled BSDF'].inputs['Base Color']);return m
def paint(o,fn):   # fn(단위 구 좌표) -> 색
    m=o.data;m.materials.clear();m.materials.append(vmat());a=m.color_attributes.new('c','FLOAT_COLOR','POINT')
    for i,v in enumerate(m.vertices):a.data[i].color=fn(v.co.normalized())
def pball(loc,sc,fn,rot=(0,0,0),seg=400):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg,ring_count=seg//2,location=loc,rotation=rot);o=bpy.context.object;o.scale=sc;smooth(o);paint(o,fn);return o
W=lin('#fffaf2')
KIND={'nyang':dict(c=lin('#b08763'),d=lin('#6b4c39'),ear='#b08763',inn='#f3b9ab',iris='#8fae6a',nose='#e58f86',arm='#fffaf2'),
      'nabi':dict(c=lin('#3d3a44'),d=lin('#3d3a44'),ear='#3d3a44',inn='#ff9f97',iris='#6fae7c',nose='#f29a97',arm='#fffaf2')}
def cat(kind,loc,sc,ang=0,tilt=(0,0),hold=None,wave=True,scarf=None,mood='',arms=None):
    k=KIND[kind];ny=kind=='nyang'
    def head(p):
        x,y,z=p;ax=abs(x);col=k['c']
        if ny:   # 이마·볼 줄무늬
            s=0
            for c0 in(0,.17,.34):s=max(s,(1-ss(.022,.06,abs(ax-c0-.12*(z-.6))))*ss(.52,.6,z)*(1-ss(.93,.98,z)))
            for z0 in(.02,.2):s=max(s,(1-ss(.028,.045,abs(z-z0-.25*(ax-.8))))*ss(.74,.8,ax))
            col=mix(col,k['d'],s)
        # 흰 콧등(위로 뾰족) + 흰 주둥이
        if ny:hw=.0 if z>.5 else .19*((.5-z)/.5)**.7 if z>0 else .19
        else:hw=.0 if z>.55 else .24*((.55-z)/.55)**.8 if z>0 else .24
        zl=-.16-.1*math.sin(min(1,ax/.8)*math.pi) + (.0 if ny else .02)
        front=ss(.12,.02,y) if False else (1-ss(.1,.16,y))
        w=max(1-ss(hw-.03,hw+.03,ax) if hw>0 else 0,1-ss(zl-.03,zl+.03,z))*front
        w=max(w,(1-ss(-.62,-.55,z)))
        return mix(col,W,w)
    def body(p):
        x,y,z=p;t=ss(.0,.06,y+.12-.25*max(0,z)) if ny else ss(0,.07,y+.42-.1*z);col=k['c']
        if ny:col=mix(col,k['d'],(1-ss(.05,.09,abs(((z*2.6)%1)-.5)))*.9)
        return mix(W,col,t)
    def f():
        pball((0,.05,.66 if ny else .64),(.43,.4,.68) if ny else (.86,.7,.68),body)
        H=(0,-.03,1.62);R=(.77,.68,.655) if ny else (1.0,.78,.7);pball(H,R,head)
        def on(x,z,out=0):   # 얼굴 표면 점
            q=max(.0,1-(x/R[0])**2-((z)/R[2])**2);return (H[0]+x,H[1]-R[1]*math.sqrt(q)-out,H[2]+z)
        for s in(-1,1):
            # 귀
            for o_,r1,h,c in((0,.31,.56,k['ear']),(-.085,.2,.38,k['inn'])):
                n=24;v=[];q=[]
                L=[((1-t**2.6)**.75,t) for t in [j/10 for j in range(11)]]
                for rr,t in L:
                    for i in range(n):
                        a=2*math.pi*i/n;v.append((r1*rr*math.cos(a),o_+.45*r1*rr*math.sin(a),h*t))
                for j in range(10):
                    for i in range(n):q.append((j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i))
                e=mesh(v,q,c);e.location=((.43 if ny else .56)*s,-.08,2.06 if ny else 2.08);e.rotation_euler=(-.08,.42*s,0)
            # 눈
            ex,ez=(.31 if ny else .36)*s,.02;p=on(ex,ez);ry=.42*s
            shut=mood in('joy','sleep') or (mood=='wink' and s>0)
            if shut:   # 감은 눈: 웃음은 위로, 졸음은 아래로 휜 선
                up=-1 if mood=='sleep' else 1;tube([on(ex+dx*s,ez+up*(.075-9*dx*dx) ,.03) for dx in(-.13,-.09,-.045,0,.045,.09,.13)],.026,'#3a2a2a' if ny else '#f4e8ea')
            else:
                ball((p[0],p[1]+.01,p[2]),(.155,.06,.165),k['iris'],.18,(0,0,ry));ball((p[0]-.01*s,p[1]-.03,p[2]-.005),(.115,.045,.14),'#2b2630',.12,(0,0,ry))
                ball((p[0]+.045,p[1]-.085,p[2]+.055),(.036,.02,.04),'#ffffff',.2);ball((p[0]-.035,p[1]-.08,p[2]-.055),(.018,.012,.02),'#ffffff',.2)
                if not ny and mood!='wow':   # 나비: 도도하게 반쯤 감은 눈꺼풀
                    bpy.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=24);l=bpy.context.object;me=l.data
                    import bmesh;b=bmesh.new();b.from_mesh(me);bmesh.ops.delete(b,geom=[v for v in b.verts if v.co.z<-.2],context='VERTS');b.to_mesh(me);b.free()
                    l.scale=(.178,.095,.172);l.location=(p[0],p[1]+.01,p[2]+.025);l.rotation_euler=(0,-.13*s,ry);smooth(l);me.materials.append(mat(k['ear'],.5,.15))
                if ny:   # 냥이 속눈썹
                    for q0,q1,q2 in((.13,.09,.09),(.15,.03,.1)):tube([(p[0]+q0*s,p[1]+.0,p[2]+q1),(p[0]+(q0+q2)*s,p[1]+.02,p[2]+q1+.07)],.016,'#4a352a')
            ball(on((.47 if ny else .56)*s,-.2,-.02),(.1,.03,.06),'#ffb3ad',.6,(0,0,.7*s))
            ball(on(.095*s,-.245,-.035),(.135,.09,.1),'#fffaf2',.5)
            for d in(0,1):   # 수염
                a=on(.3*s,-.2-.09*d);tube([a,(a[0]+.42*s,a[1]+.02,a[2]+.05-.1*d)],.012,'#ffffff' if not ny else '#fffaf2')
            ball(((.19 if ny else .34)*s,-.36 if ny else -.5,.12),(.155,.22,.135) if ny else (.22,.26,.16),'#fffaf2',.5)
        n=on(0,-.15);ball((n[0],n[1]-.065,n[2]),(.075,.05,.052),k['nose'],.35)
        if ny:ball((.085,n[1]-.05,n[2]+.045),(.05,.03,.04),'#7a5642',.5)       # 냥이 코 옆 점
        else:ball((.036,n[1]-.078,n[2]+.006),(.05,.045,.045),'#35313b',.35)     # 나비 반쪽 까만 코
        m=on(0,-.33);y=m[1]-.055
        if mood in('wow','joy'):ball((0,y+.0,1.62-.33),(.06,.05,.075) if mood=='wow' else (.1,.05,.07),'#b5545a',.5)
        for s in(-1,1):tube([(0,y-.01,1.62-.235),(.045*s,y-.02,1.62-.3),(.12*s,y+.005,1.62-(.27 if ny else .245 if s>0 else .3))],.013,'#5a4048')
        ac=k['arm']
        if arms is not None:
            for a in arms:tube(a,.105 if ny else .14,ac)
        elif ny:
            tube([(-.33,-.1,.95),(-.6,-.2,1.0),(-.74,-.3,1.24)] if wave else [(-.32,-.14,.92),(-.42,-.3,.7),(-.4,-.38,.52)],.105,ac)
            if hold:tube([(.33,-.1,.92),(.6,-.28,.86),(.78,-.42,.95)],.105,ac);flag((.82,-.47,.1),.98,hold,h=2.75)
            else:tube([(.32,-.14,.92),(.42,-.3,.7),(.4,-.38,.52)],.105,ac)
        else:   # 나비: 배 위에 팔짱
            tube([(-.72,-.2,.92),(-.62,-.62,.76),(-.12,-.76,.74)],.14,ac);tube([(.72,-.2,.92),(.64,-.62,.86),(.1,-.8,.9)],.14,ac)
        if ny and arms is None:ball((-.52,-.165,.97),(.125,.125,.1),'#b08763',.5)                    # 냥이 앞다리 얼룩
        tube([(.1,.45,.25),(.55,.75,.35),(.85,.7,.8),(.75,.62,1.15)] if not hold and ny else [(.5,.5,.25),(1.0,.55,.3),(1.22,.45,.75),(1.02,.4,1.12),(1.18,.36,1.36)] if not hold else [(-.1,.45,.25),(-.6,.75,.3),(-.95,.65,.7),(-.9,.6,1.05)],.12,k['ear'])
        if scarf:
            tube([((.4 if ny else .46)*math.cos(t),-.02+(.36 if ny else .4)*math.sin(t),1.06) for t in [math.pi*.5+i*math.pi/6 for i in range(13)]],.085,scarf)
            ball((0,-.42 if ny else -.46,.96),.085,'#ffd672',.25)
    return grp(newobjs(f),loc,sc,ang,tilt)
