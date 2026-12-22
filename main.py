import asyncio
import os
import json
from fastapi.middleware.cors import CORSMiddleware
from pathlib import Path
from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import FileResponse
from engine import decide
from semantic import unique_object,process,verify,enabled,provider,reproduce,eligible,normalize

app = FastAPI(title='ProofGate',version='1.3.3')
origins=[x.strip() for x in os.getenv('PROOFGATE_ORIGINS','').split(',') if x.strip()]
if origins:
    app.add_middleware(CORSMiddleware,allow_origins=origins,allow_methods=['POST','GET'],
                       allow_headers=['Content-Type'])
ROOT = Path(__file__).parent
presets = json.loads((ROOT/'cases.json').read_text())


@app.get('/')
def home():
    return FileResponse(ROOT/'index.html')


@app.get('/health')
@app.get('/api/health')
def health():
    return {'status':'ok','simulation':True,"model_enabled":enabled(),"configured_model":provider()[1] or None}


@app.get('/api/v1/presets')
def examples():
    return presets


@app.middleware('http')
async def bounded(request: Request,call_next):
    if request.method=='POST':
        from fastapi.responses import JSONResponse
        buf = bytearray()
        async for chunk in request.stream():
            buf.extend(chunk)
            if len(buf)>524288:
                return JSONResponse({'detail':'Maximum 512 KiB'},413)
        try:
            obj=json.loads(buf,object_pairs_hook=unique_object)
            json.dumps(obj,allow_nan=False,ensure_ascii=False).encode()
            if not isinstance(obj,dict):
                raise ValueError()
        except (ValueError,RecursionError,UnicodeError):
            return JSONResponse({'detail':'Expected a JSON object'},400)
        request.state.packet=obj
    return await call_next(request)


schema={'requestBody':{'required':True,'content':{'application/json':{'schema':{'type':'object'},'example':{k:v for k,v in presets[0].items() if k not in ('label','expected_decision','domain')}}}}}


@app.post('/api/deception-challenge',openapi_extra=schema)
@app.post('/api/v1/decide',openapi_extra=schema)
async def decision(request:Request, semantic:bool | None=None):
    try:
        async with asyncio.timeout(24):
            if semantic is False:
                return decide(request.state.packet)
            return await process(request.state.packet,force=bool(semantic))
    except TimeoutError:
        raise HTTPException(504,'Decision deadline exceeded')


@app.post('/api/v1/counterfactual',openapi_extra=schema)
def replay(request:Request):
    """Evaluate the entire modified packet without changing any stored record."""
    obj=request.state.packet
    if 'baseline' not in obj:
        return decide(obj)
    try:
        packet=obj['packet']
        original=obj['baseline']['packet']
        result=obj['baseline']['result']
        if not isinstance(packet,dict) or not verify(original,result):
            raise ValueError()
        if result.get('mode')=='model_assisted':
            if eligible(normalize(packet)[0])!=eligible(normalize(original)[0]):
                raise ValueError()
            return reproduce(packet,result['translation'],[])
        return decide(packet)
    except (LookupError,ValueError,TypeError,AttributeError,RecursionError,OverflowError):
        raise HTTPException(409,'Source or translation changed. Run a new decision.')


@app.post('/api/v1/verify')
def verify_bundle(request:Request):
    obj=request.state.packet
    if not isinstance(obj.get('packet'),dict):
        raise HTTPException(400,'Include packet and result')
    return {'matches_replay':verify(obj["packet"],obj.get("result"))}
