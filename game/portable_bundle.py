from pathlib import Path
import base64,gzip,hashlib,json,re,os
base=Path(__file__).parent.resolve()
game=base/'lan'
def read(f):return (game/f).read_text('utf8')
def b64(b):return base64.b64encode(b).decode()
def compress(b):return b64(gzip.compress(b,6,mtime=0))
def module(name):return "(function(){const module={exports:{}},require=n=>{if(n!=='./rules.js')throw Error('module');return CampusRules};\n"+read(name)+"\nreturn module.exports})()"
def inline():
 recipes=json.loads((base/'venue_recipes.json').read_text('utf8'))
 for n,r in recipes.items():
  src=Path(os.environ['XBMAP_OUT'])/'lan/public'/(n+'.glb')
  assert hashlib.sha256(src.read_bytes()).hexdigest()==r['sha'],n
 html=read('index.html')
 static={'campus.jpg':'image/jpeg','mark.svg':'image/svg+xml'}
 html=re.sub(r'<link rel="stylesheet" href="(.*?)">',lambda m:'<style>'+read(m[1])+'</style>',html)
 html=re.sub(r'<script src=".*?"></script>','',html)
 scripts=[
  '"use strict";window.CampusConfig=__BOOT_INFO__;',
  'const {THREE,GLTFLoader,Reflector}=parent.CampusInline.engine;const CampusArt=k=>"data:image/webp;base64,"+parent.CampusInline.actors[k].img;',
  read('grounds.js'),read('rules.js'), read('art.js'),read('table.js'),read('equipment.js'),read('rallies.js'),read('team.js'),read('court.js'),read('field.js'),
  'window.CampusDirect='+module('direct.cjs')+';\n',
  'window.CampusLocal='+module('portable.cjs')+'({R:CampusRules,S:'+module('sports.js')+',F:'+module('full.cjs')+',N:'+module('netgames.cjs')+',createRoom:'+module('room.cjs')+',practice:'+module('practice.cjs')+',config:window.CampusConfig});\n',
  read('client.js')]
 js='\n;\n'.join(scripts)
 for a in ['a','k','g.p[n].avatar']:
  x="'+"+a+"+'.webp"
  assert x in js
  js=js.replace(x,"'+CampusArt("+a+")+'")
 js=js.replace("'url('+({landlord:'l',chess:'c',gomoku:'g'})[k]+'.jpg)'","'linear-gradient(120deg,#2d705f,#19493f)'")
 assert '.webp' not in js
 html=html.replace('</body>','<script>'+js.replace('</script','<\\/script')+'</script></body>')
 for f,t in static.items():html=html.replace(f,'data:'+t+';base64,'+b64((game/f).read_bytes()))
 return (base/'portable_shell.js').read_text('utf8').replace('__ROOM_FRAME__',compress(html.encode('utf8'))).replace('__ROOM_RECIPES__',compress(json.dumps(recipes,separators=(',',':')).encode()))

