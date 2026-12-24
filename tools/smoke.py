"""Verify health plus a real upload/read, without calling a GenAI model."""
import base64
import json
import os
from pathlib import Path
import time
from urllib.request import Request,urlopen
url=os.environ['APP_URL'].rstrip('/')
for attempt in range(18):
 try:
  with urlopen(url+'/health',timeout=15) as r: health=json.load(r)
  assert health['version']=='v3' and health['genai_enabled'] is True
  break
 except Exception:
  if attempt==17: raise
  time.sleep(5)
headers={'X-Lab-Token':os.environ['LAB_ACCESS_TOKEN'],'Content-Type':'application/json'}
image=(Path(__file__).resolve().parents[1]/'app/samples/test_picture.png').read_bytes()
req=Request(url+'/upload',data=json.dumps({'image_base64':base64.b64encode(image).decode()}).encode(),headers=headers)
with urlopen(req,timeout=60) as r:
 assert r.status==201
 record=json.load(r)
with urlopen(Request(url+'/photos/'+record['id'],headers=headers),timeout=30) as r:
 assert json.load(r)['sha256']==record['sha256']
with urlopen(Request(url+'/photos/'+record['id']+'/thumbnail',headers=headers),timeout=30) as r:
 assert r.read(8)==b'\x89PNG\r\n\x1a\n'
print('v3 health, cloud write, metadata read and PNG retrieval passed. GenAI needs a separate manual acceptance check.')
