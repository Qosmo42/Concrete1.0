from pathlib import Path
import base64,gzip,re,json
root=Path(__file__).resolve().parent
import os
out=Path(os.environ['XBMAP_OUT'])
from engine import libs,text
def b64(file):return base64.b64encode(gzip.compress(file.read_bytes(),5,mtime=0)).decode()
cast=[('frog','奶蛙',1.62),('mouse','奶鼠',1.36),('little','小奶蛙',1.21),('pink','普通奶粉',1.61),('soy','豆奶',1.52)]
def actorTable():
 a=root/'actors'
 return [[id,name,h,base64.b64encode((a/(id+'_cover.webp')).read_bytes()).decode(),b64(a/(id+'_game.glb'))] for id,name,h in cast]
party=text(root/'party.js').replace('__ACTOR_TABLE__',json.dumps(actorTable(),ensure_ascii=False))
from portable_bundle import inline
p=text(root/'tour.html').replace('__CLUB_CSS__',text(root/'clubmap.css')).replace('__CLUB_HTML__',text(root/'clubmap.html')).replace('__ATLAS_CSS__',text(root/'atlas.css')).replace('__ATLAS_HTML__',text(root/'atlas.html')).replace('__MOVES__',text(root/'moves.js')).replace('__ENVIRONMENT__',text(root/'environment.js')).replace('__APP__',text(root/'contact.js')+'\n'+text(root/'forest.js')+'\n'+text(root/'places.js')+'\n'+text(root/'footing.js')+'\n'+text(root/'formation.js')+'\n'+text(root/'flight.js')+'\n'+party+'\n'+text(root/'tour.js').replace('__CAMPUS_INLINE__',inline()).replace('__CLUB_JS__',text(root/'lan/art.js')+'\n'+text(root/'lan/grounds.js')+'\n'+text(root/'clubmap.js')).replace('__INTERIOR__',text(root/'inside.js')).replace('__ATLAS__',text(root/'atlas.js'))).replace('__LIBS__',libs.replace('</script>','<\\/script>'))
for key,file in [('AIRSPACE',root/'airspace.bin'),('NAV',root/'nav.json'),('CHART',root/'chart.json'),('HILLS',out/'Yuzhong_Horizon.glb'),('GLB',out/'Yuzhong_Game.glb')]:
 p=p.replace('__'+key+'__',b64(file))
(out/'index.html').write_text(p,encoding='utf8')
print('html',len(p)//1000,'kB')

