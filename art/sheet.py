from cat import *
import sys
slab(Polygon([(-30,-30),(30,-30),(30,30),(-30,30)]),-.6,0,'#cfe8f8',.05)
for x,k in((-1.75,'nyang'),(1.6,'nabi')):
    slab(rnd(Polygon([(x+1.25*(1+.05*math.sin(3*t))*math.cos(t),.1+1.1*(1+.05*math.sin(3*t))*math.sin(t)) for t in [i*math.pi/60 for i in range(120)]]),.1),.01,.35,'#ffd672',.13)
cat('nyang',(-1.95,0,.35),1,.12,hold='#ff7a6b');cat('nabi',(1.6,0,.35),1.04,-.05,wave=False)
area((-6,-6,11),6,1250,'#fff8ee',(0,0,1));area((8,-6,6),8,330,'#dff1ff',(0,0,1))
render(sys.argv[1],int(sys.argv[2]),int(int(sys.argv[2])*.72),(0,-12,5.2),(0.1,0,1.45),6.7,'#eef8ff',.68,int(sys.argv[3]))
