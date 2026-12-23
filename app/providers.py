"""Server-side adapters. No credentials or provider URLs are accepted from browsers."""
import json, os, re, hashlib
import httpx
from .retrieval import hash_vector

class ProviderError(RuntimeError): pass

class ModelGateway:
    def __init__(self):
        self.ollama=os.getenv("OLLAMA_URL","").rstrip("/")
        self.ollama_model=os.getenv("OLLAMA_MODEL","qwen2.5:7b")
        self.ollama_num_ctx=max(4096,min(32768,int(os.getenv("OLLAMA_NUM_CTX","") or "8192")))
        self.embed_model=os.getenv("OLLAMA_EMBED_MODEL","")
        self.gemini_key=os.getenv("GEMINI_API_KEY","")
        self.gemini_model=os.getenv("GEMINI_MODEL","gemini-2.5-flash")
        self.embed_id=f"ollama:{self.embed_model}" if self.ollama and self.embed_model else "hash:v1"
    def available(self,provider):
        return provider=="offline" or (provider=="ollama" and bool(self.ollama)) or (provider=="gemini" and bool(self.gemini_key))
    def modes(self):
        return {x:self.available(x) for x in ("offline","ollama","gemini")}
    def embed(self,texts):
        if self.embed_id=="hash:v1": return [hash_vector(t) for t in texts]
        vectors=[]
        try:
            with httpx.Client(timeout=90) as client:
                for i in range(0,len(texts),32):
                    r=client.post(self.ollama+"/api/embed",json={"model":self.embed_model,"input":texts[i:i+32]})
                    r.raise_for_status(); batch=r.json()["embeddings"]
                    if len(batch)!=len(texts[i:i+32]) or not batch or not batch[0]: raise ValueError("invalid embeddings")
                    vectors.extend(batch)
            if len({len(v) for v in vectors})!=1: raise ValueError("incompatible vectors")
            return vectors
        except Exception as e: raise ProviderError("Local embedding service is unavailable. Check Ollama configuration.") from e
    def generate(self,provider,system,prompt):
        try:
            if provider=="ollama":
                r=httpx.post(self.ollama+"/api/chat",json={"model":self.ollama_model,"stream":False,"messages":[{"role":"system","content":system},{"role":"user","content":prompt}],"format":"json","options":{"temperature":0,"num_ctx":self.ollama_num_ctx,"num_predict":1200}},timeout=100)
                r.raise_for_status(); raw=r.json()["message"]["content"]
            elif provider=="gemini":
                # Header keeps key out of request URLs.
                model=self.gemini_model.removeprefix("models/")
                if not re.fullmatch(r"[A-Za-z0-9_.-]+",model): raise ValueError("invalid model")
                r=httpx.post(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",headers={"x-goog-api-key":self.gemini_key},json={"systemInstruction":{"parts":[{"text":system}]},"contents":[{"parts":[{"text":prompt}]}],"generationConfig":{"temperature":0,"responseMimeType":"application/json","maxOutputTokens":1800}},timeout=100)
                r.raise_for_status(); raw="".join(p.get("text","") for p in r.json()["candidates"][0]["content"]["parts"] if not p.get("thought"))
            else: raise ValueError("offline uses no generative model")
            parsed=json.loads(raw)
            if not isinstance(parsed,dict): raise ValueError("invalid response")
            return parsed
        except Exception as e: raise ProviderError("Generation service did not return a valid answer.") from e

class QdrantIndex:
    """Optional remote acceleration. SQLite remains the authoritative index."""
    def __init__(self):
        self.url=os.getenv("QDRANT_URL","").rstrip("/")
        self.headers={"api-key":os.environ["QDRANT_API_KEY"]} if os.getenv("QDRANT_API_KEY") else {}
    def collection(self,embed_id,dim):
        suffix=hashlib.sha256(embed_id.encode()).hexdigest()[:12]
        return f"documind_{suffix}_{dim}"
    def request(self,method,path,**kwargs):
        r=httpx.request(method,self.url+path,headers=self.headers,timeout=10,**kwargs); r.raise_for_status(); return r.json()
    def upsert(self,workspace,document,rows,embed_id):
        if not self.url or not rows: return False
        coll=self.collection(embed_id,len(rows[0]["vector"]))
        try:
            try: self.request("GET",f"/collections/{coll}")
            except httpx.HTTPStatusError as e:
                if e.response.status_code!=404: raise
                try: self.request("PUT",f"/collections/{coll}",json={"vectors":{"size":len(rows[0]["vector"]),"distance":"Cosine"}})
                except httpx.HTTPStatusError as x:
                    if x.response.status_code!=409: raise
            for i in range(0,len(rows),128):
                points=[{"id":r["id"],"vector":r["vector"],"payload":{"workspace":workspace,"document":document}} for r in rows[i:i+128]]
                self.request("PUT",f"/collections/{coll}/points?wait=true",json={"points":points})
            return True
        except Exception: return False
    def search(self,workspace,document_ids,vector,embed_id,limit=40):
        if not self.url or not document_ids: return None
        coll=self.collection(embed_id,len(vector))
        try:
            data=self.request("POST",f"/collections/{coll}/points/query",json={"query":vector,"filter":{"must":[{"key":"workspace","match":{"value":workspace}},{"key":"document","match":{"any":document_ids}}]},"limit":limit,"with_payload":False})
            return {p["id"]:p["score"] for p in data["result"]["points"]}
        except Exception: return None
    def delete(self,workspace,document,embed_id,dim):
        if not self.url or not dim: return True
        try:
            coll=self.collection(embed_id,dim)
            self.request("POST",f"/collections/{coll}/points/delete?wait=true",json={"filter":{"must":[{"key":"workspace","match":{"value":workspace}},{"key":"document","match":{"value":document}}]}})
            return True
        except Exception: return False
