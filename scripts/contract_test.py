#!/usr/bin/env python3
import json, sys, urllib.request, urllib.error, uuid
from pathlib import Path
port=int(sys.argv[1]) if len(sys.argv)>1 else 8081
base=f'http://127.0.0.1:{port}'
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def req(method,path,body=None,expected=(200,)):
    request=urllib.request.Request(base+path,data=None if body is None else json.dumps(body).encode(),
        method=method,headers={'Accept':'application/json','Content-Type':'application/json'})
    try:
        with opener.open(request,timeout=20) as r: status=r.status; b=r.read().decode()
    except urllib.error.HTTPError as e:status=e.code;b=e.read().decode()
    assert status in expected,(method,path,status,b[:1500])
    print(method,path,status,flush=True)
    return json.loads(b) if b and b.startswith(('{','[')) else b
def items(data):
    if isinstance(data,list):return data
    if 'content' in data:return data['content']
    return next(iter(data['_embedded'].values()),[])
def meta(data):
    return data.get('page',data)
suffix=uuid.uuid4().hex
cat=None; item=None
try:
    cs=req('GET','/categories?page=0&size=2&sort=id,asc');assert len(items(cs))==2 and meta(cs)['totalElements']==2000
    req('GET','/categories/1')
    p=req('GET','/items?page=0&size=2&sort=id,asc');assert len(items(p))==2 and meta(p)['totalElements']==100000
    req('GET','/items/1')
    filt=req('GET','/items?categoryId=1&page=0&size=3&sort=id,asc');assert len(items(filt))==3 and meta(filt)['totalElements']==50
    assert [i['id'] for i in items(filt)]==[1,2,3]
    rel=req('GET','/categories/1/items?page=0&size=4&sort=id,asc')
    assert len(items(rel))==4 and meta(rel)['totalElements']==50
    catbody={'code':'T-'+suffix[:28],'name':'Test category','description':'test'}
    cat=req('POST','/categories',catbody,(201,))['id']
    catbody['name']='Updated cat';req('PUT',f'/categories/{cat}',catbody,(200,204))
    itembody={'sku':'TEST-'+suffix,'name':'Test item','price':42.5,'stock':5,'category':base+'/categories/'+str(cat),'description':'test'}
    item=req('POST','/items',itembody,(201,))['id']
    itembody['price']=52.5;req('PUT',f'/items/{item}',itembody,(200,204))
    assert float(req('GET',f'/items/{item}')['price'])==52.5
    req('DELETE',f'/items/{item}',expected=(200,204));req('GET',f'/items/{item}',expected=(404,));item=None
    req('DELETE',f'/categories/{cat}',expected=(200,204));cat=None
    health=req('GET','/actuator/health');assert health['status']=='UP'
    request=urllib.request.Request(base+'/actuator/prometheus')
    with opener.open(request,timeout=10) as resp: metrics=resp.read().decode()
    assert 'jvm_memory_used_bytes' in metrics and 'hikaricp_connections_active' in metrics
    print('PROMETHEUS OK')
finally:
    if item: req('DELETE',f'/items/{item}',expected=(200,204,404))
    if cat: req('DELETE',f'/categories/{cat}',expected=(200,204,404))
print('CONTRAT OK',flush=True)
