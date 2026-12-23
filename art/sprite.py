from cat import *
import sys
k,out,px=sys.argv[1],sys.argv[2],int(sys.argv[3])
S.render.film_transparent=True
if k=='nyang':cat('nyang',(-.35,0,0),1,.12,hold='#ff7a6b');v=(.32,1.5,3.75)
if k=='nabi':cat('nabi',(0,0,0),1,-.05,wave=False);v=(.1,1.25,2.95)
if k=='nyangf':cat('nyang',(0,0,0),1,.06);v=(0,1.72,1.85)
if k=='nabif':cat('nabi',(0,0,0),1,-.04,wave=False);v=(0,1.7,2.1)
if k=='pair':cat('nyang',(-1.0,0,0),1.05,.1);cat('nabi',(.95,0,0),1,-.1,wave=False);v=(.17,1.3,4.45)
if k=='flag':flag((-.7,0,0),1,'#ff7a6b',ang=.05,h=2.6);v=(0,1.35,2.95)
area((-6,-6,11),6,1250,'#fff8ee',(0,0,1));area((8,-6,6),8,330,'#dff1ff',(0,0,1))
render(out,px,px,(0,-12,1.2+4),(v[0],0,v[1]),v[2],'#eef8ff',.75,40)
