"""Assemble LAN kit. Only the explicit public/ files are reachable over HTTP."""
from pathlib import Path
import json,struct,hashlib,shutil,os,sys,gzip,copy,base64
recipes={}
root=Path(__file__).resolve().parent
out=Path(os.environ['XBMAP_OUT'])
deploy=out/'lan'
net=root.parent/'network'
public=deploy/'public'
source=root/'lan'
public.mkdir(parents=True,exist_ok=True)
def copynew(p,q):
 q.parent.mkdir(exist_ok=True,parents=True)
 if not q.exists() or q.stat().st_size!=p.stat().st_size or p.stat().st_mtime>q.stat().st_mtime:
  shutil.copy2(p,q)
def save(q,b):
 if isinstance(b,str):b=b.encode('utf-8')
 if not q.exists() or q.read_bytes()!=b:q.write_bytes(b)
def setup():
 # Node.js is supplied by the host. Only ship the portable runtime dependencies.
 for p in (net/'ws').rglob('*'):
  if p.is_file() and p.suffix not in ('.md','.mjs') and p.name!='browser.js':copynew(p,deploy/p.relative_to(net))
 copynew(net/'qrcode-generator/qrcode.js',public/'qr.js')
 copynew(net/'qrcode-generator/LICENSE',deploy/'QRCode-LICENSE.txt')
 copynew(root.parent/'package'/'LICENSE',deploy/'Three-LICENSE.txt')
def vendor():
 from engine import libs
 save(public/'engine.js',libs)
def glb_subset(data,blob,names,filename):
 original=copy.deepcopy(data)
 d={'asset':original['asset'],'scene':0,'scenes':[{'nodes':[]}],'buffers':[{}]}
 encoded=bytearray();remaps={};sections=[]
 def mapone(kind,k):
  if (kind,k) in remaps:return remaps[(kind,k)]
  row=original[kind][k];table=d.setdefault(kind,[])
  new=len(table);remaps[kind,k]=new;table.append(row)
  if kind=='nodes':
   if 'mesh' in row:row['mesh']=mapone('meshes',row['mesh'])
   if 'children'in row:row['children']=[mapone('nodes',j) for j in row['children']]
  if kind=='meshes':
   for p in row['primitives']:
    if 'indices'in p:p['indices']=mapone('accessors',p['indices'])
    p['attributes']={a:mapone('accessors',v) for a,v in p['attributes'].items()}
    p['material']=mapone('materials',p['material'])
  if kind=='materials':
   for attr in (row,row.get('pbrMetallicRoughness',{})):
    for key,ref in attr.items():
     if key.endswith('Texture'):ref['index']=mapone('textures',ref['index'])
  if kind=='textures':
   row['source']=mapone('images',row['source'])
   if 'sampler'in row:row['sampler']=mapone('samplers',row['sampler'])
  if kind in ('images','accessors'):row['bufferView']=mapone('bufferViews',row['bufferView'])
  if kind=='bufferViews':
   a=row.get('byteOffset',0);b=a+row['byteLength']
   sections.append([a,b-a,len(encoded)]);row['byteOffset']=len(encoded);encoded.extend(blob[a:b]);encoded.extend(bytes(-len(encoded)%4))
  return new
 ids=[i for i in data['scenes'][0]['nodes'] if data['nodes'][i]['name'] in names]
 if filename.stem=='tennis':
  for i in ids:
   node=original['nodes'][i]
   if node['name']=='树木与绿篱':
    node['children']=[j for j in node.get('children',[]) if sum((v-m)**2 for v,m in zip(original['nodes'][j]['translation'][::2],[303.65,-274]))<132**2]
    for j in node['children']:original['nodes'][j].setdefault('extras',{})['sharedModel']='tree'
 assert len(ids)==len(names),(ids,names)
 d['scenes'][0]['nodes']=[mapone('nodes',j) for j in ids];d['buffers'][0]['byteLength']=len(encoded)
 j=json.dumps(d,separators=(',',':'),ensure_ascii=False).encode()
 j+=b' '*(-len(j)%4)
 result=struct.pack('<4sIII4s',b'glTF',2,28+len(j)+len(encoded),len(j),b'JSON')+j+struct.pack('<I4s',len(encoded),b'BIN\0')+encoded
 header=result[:len(result)-len(encoded)]
 recipes[filename.stem]={'header':base64.b64encode(header).decode('ascii'),'size':len(result),'spans':sections,'sha':hashlib.sha256(result).hexdigest()}
 save(filename,result)
 print(filename.name,len(result))
def assets():
 for k in ['frog','mouse','little','pink','soy']:
  copynew(root/'actors'/(k+'_game.glb'),public/(k+'.glb'))
  copynew(root/'actors'/(k+'_cover.webp'),public/(k+'.webp'))
 with open(out/'Yuzhong_Game.glb','rb')as f:
  f.seek(12);data=json.loads(f.read(struct.unpack('<II',f.read(8))[0]));blob=f.read(struct.unpack('<II',f.read(8))[0])
 for label,names in [
  ('tennis',['室外球场','校区地台','环路与支路','树木与绿篱','浴室及动力用房','篮排馆','路灯与步道设施','栖英居 · 2号楼','栖英居 · 3号楼','栖英居 · 4号楼','后勤及附属用房']),('badminton',['羽乒馆','羽乒馆 · 馆内']),('hoops',['篮排馆','篮排馆 · 主场与回廊']),
  ('landlord',['致真楼','致真楼 · 1 层 · 门厅与通廊','致真楼 · 1 层 · 前2 · 117 · 公共教室']),
  ('chess',['博雅楼','博雅楼 · 2 层 · 门厅与通廊','博雅楼 · 2 层 · 前2 · 210 · 多媒体教室']),
  ('gomoku',['致善楼','致善楼 · 1 层 · 门厅与通廊','致善楼 · 1 层 · 前2 · 102 · 研讨室'])]:
  glb_subset(data,blob,names,public/(label+'.glb'))
 (root/'venue_recipes.json').write_text(json.dumps(recipes,separators=(',',':')),'utf8')
def build():
 for src in source.iterdir():
  if src.suffix in ('.html','.css','.js','.jpg','.webp','.svg','.json') and src.name not in ('sports.js',):
   copynew(src,public/src.name)
  if src.name in ('server.cjs','sports.js','rules.js','full.cjs','netgames.cjs','room.cjs','grounds.js'):copynew(src,deploy/src.name)
 for src in public.iterdir():
  if src.suffix in ('.glb','.js','.html','.css','.svg','.json'):
   gz=src.with_suffix(src.suffix+'.gz')
   if not gz.exists()or gz.stat().st_mtime<src.stat().st_mtime:
    gz.write_bytes(gzip.compress(src.read_bytes(),5,mtime=0))
if __name__=='__main__':
 assets()
 if '--lan' in sys.argv:
  setup();vendor();build()
