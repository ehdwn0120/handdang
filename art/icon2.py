from cat import *
import sys
p=PALS['M']
slab(Polygon([(-30,-30),(30,-30),(30,30),(-30,30)]),-.6,0,p['sea'],.05)
def pl(r,x=0,y=0):return rnd(Polygon([(x+r*(1+.05*math.sin(3*t+.5)+.03*math.sin(5*t))*math.cos(t),y+r*.82*(1+.05*math.sin(3*t+.5))*math.sin(t)) for t in [i*math.pi/90 for i in range(180)]]),.15)
slab(pl(2.45,0,.1),.01,.3,p['base'],.12);slab(pl(2.3,0,.1),.2,.75,p['on'],.17)
flag((-.3,.75,.7),1.12,p['pt'],ang=.05,h=3.3)
cat('nyang',(-1.02,-.1,.75),1.12,.1);cat('nabi',(.92,-.15,.75),1.03,-.1,wave=False)
area((-6,-7,11),6,1350,'#fff8ee',(0,0,1));area((8,-6,6),8,330,'#dff1ff',(0,0,1))
render(sys.argv[1],int(sys.argv[2]),int(sys.argv[2]),(0,-12,5),(0.08,0,2.6),4.75,'#eef8ff',.68,int(sys.argv[3]))
