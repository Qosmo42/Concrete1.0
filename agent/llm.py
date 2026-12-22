"""Single-model OpenAI wrapper with response cache and persistent hard spend caps."""
import base64, hashlib, json, math, os, random, re, sqlite3, threading, time
from contextlib import contextmanager
from pathlib import Path
from typing import Any
from openai import OpenAI
from .config import CACHE_DIR, GLOBAL_COST_CAP_USD, MAX_LLM_CALLS_PER_CASE, MAX_RUN_COST_USD, PLANNER_MODEL, PROMPT_VERSION, SETTINGS, TRACE_DIR

RATE_INPUT=0.15
RATE_OUTPUT=0.60
_ledger_lock=threading.Lock()

class BudgetCapReached(RuntimeError):
    """Raised before a request when its conservative maximum would cross a cap."""

@contextmanager
def _exclusive_ledger():
    CACHE_DIR.mkdir(parents=True,exist_ok=True)
    lock_path=CACHE_DIR/"spend_ledger.lock"
    with _ledger_lock:
        with lock_path.open("a+b") as f:
            if os.name=="nt":
                import msvcrt
                f.seek(0,2)
                if f.tell()==0: f.write(b"\0"); f.flush()
                f.seek(0); msvcrt.locking(f.fileno(),msvcrt.LK_LOCK,1)
                try: yield
                finally:
                    f.seek(0); msvcrt.locking(f.fileno(),msvcrt.LK_UNLCK,1)
            else:
                import fcntl
                fcntl.flock(f.fileno(),fcntl.LOCK_EX)
                try: yield
                finally: fcntl.flock(f.fileno(),fcntl.LOCK_UN)

def _ledger_path(): return CACHE_DIR/"spend_ledger.json"

def _read_ledger():
    path=_ledger_path()
    if path.exists(): return json.loads(path.read_text(encoding="utf-8"))
    return {"currency":"USD","global_cap_usd":GLOBAL_COST_CAP_USD,"total_usd":0.0,"reserved_usd":0.0,"seeded_prior_spend_usd":0.0,"runs":{},"entries":[{"type":"seed","amount_usd":0.0,"note":"New-spend-only ledger reset per updated budget policy."}]}

def _write_ledger(ledger):
    path=_ledger_path(); tmp=path.with_suffix(".tmp")
    tmp.write_text(json.dumps(ledger,indent=2)+"\n",encoding="utf-8",newline="\n"); tmp.replace(path)

def ledger_snapshot():
    with _exclusive_ledger():
        ledger=_read_ledger(); _write_ledger(ledger)
        return json.loads(json.dumps(ledger))

def _cost_for(prompt_tokens,completion_tokens):
    return (prompt_tokens*RATE_INPUT+completion_tokens*RATE_OUTPUT)/1_000_000

def _estimate_input_tokens(args):
    serialized=json.dumps(args,ensure_ascii=False,default=str)
    # Base64 size does not map to model tokens; low-detail images are reserved at a conservative fixed allowance.
    serialized=re.sub(r"data:image/[^;]+;base64,[A-Za-z0-9+/=]+","[LOW_DETAIL_IMAGE_RESERVED_1200_TOKENS]",serialized)
    return len(serialized.encode("utf-8"))+256

def _locked_run_and_case(ledger,run_id,case_id):
    run=ledger["runs"].setdefault(run_id,{"spent_usd":0.0,"reserved_usd":0.0,"api_calls":0,"cache_hits":0,"cases":{}})
    case=run["cases"].setdefault(case_id,{"api_calls":0,"spent_usd":0.0,"reserved_usd":0.0})
    return run,case

def _reserve(run_id,case_id,maximum):
    with _exclusive_ledger():
        ledger=_read_ledger(); run,case=_locked_run_and_case(ledger,run_id,case_id)
        if case["api_calls"]>=MAX_LLM_CALLS_PER_CASE:
            raise BudgetCapReached(f"per-case maximum of {MAX_LLM_CALLS_PER_CASE} API calls reached for {case_id}")
        projected=ledger["total_usd"]+ledger["reserved_usd"]+maximum
        run_projected=run["spent_usd"]+run["reserved_usd"]+maximum
        if projected>GLOBAL_COST_CAP_USD+1e-12:
            raise BudgetCapReached(f"global spend cap: ledger ${ledger['total_usd']:.6f} + reserved ${ledger['reserved_usd']:.6f} + call maximum ${maximum:.6f} > ${GLOBAL_COST_CAP_USD:.2f}")
        if run_projected>MAX_RUN_COST_USD+1e-12:
            raise BudgetCapReached(f"per-run spend cap: run ${run['spent_usd']:.6f} + reserved ${run['reserved_usd']:.6f} + call maximum ${maximum:.6f} > ${MAX_RUN_COST_USD:.2f}")
        ledger["reserved_usd"]+=maximum; run["reserved_usd"]+=maximum; case["reserved_usd"]+=maximum; case["api_calls"]+=1; run["api_calls"]+=1
        _write_ledger(ledger)
        return maximum

def _settle(run_id,case_id,reserved,actual,model,usage,error=None):
    with _exclusive_ledger():
        ledger=_read_ledger(); run,case=_locked_run_and_case(ledger,run_id,case_id)
        ledger["reserved_usd"]=max(0.0,ledger["reserved_usd"]-reserved); run["reserved_usd"]=max(0.0,run["reserved_usd"]-reserved); case["reserved_usd"]=max(0.0,case["reserved_usd"]-reserved)
        if actual:
            ledger["total_usd"]+=actual; run["spent_usd"]+=actual; case["spent_usd"]+=actual
        ledger["entries"].append({"type":"api_call_failed" if error else "api_call","run_id":run_id,"case_id":case_id,"model":model,"reserved_max_usd":round(reserved,8),"actual_cost_usd":round(actual,8),"prompt_tokens":usage.get("prompt_tokens",0),"completion_tokens":usage.get("completion_tokens",0),"error":error,"timestamp_utc":time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime())})
        _write_ledger(ledger)

class LLM:
    def __init__(self, trace_path: Path):
        key=os.getenv("OPENAI_API_KEY")
        if not key: raise RuntimeError("OPENAI_API_KEY is not set. Set it in the environment or code/.env before running the LLM agent.")
        self.client=OpenAI(api_key=key,timeout=SETTINGS.timeout_seconds)
        self.trace_path=trace_path; self.trace_path.parent.mkdir(parents=True,exist_ok=True)
        self.run_id=trace_path.parent.name if trace_path.parent!=TRACE_DIR else "default-run"
        self.case_id=trace_path.stem.removeprefix("judge-").removeprefix("constraints-")
        CACHE_DIR.mkdir(parents=True,exist_ok=True); self.db=CACHE_DIR/"responses.sqlite"
        with sqlite3.connect(self.db) as c: c.execute("CREATE TABLE IF NOT EXISTS responses (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
        self.usage={"calls":0,"prompt_tokens":0,"completion_tokens":0,"cached_calls":0,"cached_prompt_tokens":0,"cached_completion_tokens":0,"cost_usd_estimate":0.0,"latency_seconds":0.0}

    @property
    def available(self): return {PLANNER_MODEL}

    def complete(self,messages:list[dict[str,Any]],tools:list[dict[str,Any]],model:str|None=None,response_format:dict[str,Any]|None=None,max_tokens:int=1200):
        model=model or SETTINGS.strong_model
        if model!=PLANNER_MODEL: raise RuntimeError(f"Disabled model requested: {model}; only {PLANNER_MODEL} is allowed.")
        args={"model":model,"messages":messages,"tools":tools,"temperature":0,"seed":42,"max_tokens":max_tokens}
        if response_format: args["response_format"]=response_format
        cache_identity={"model":model,"prompt_version":PROMPT_VERSION,"request":args}
        key=hashlib.sha256(json.dumps(cache_identity,sort_keys=True,ensure_ascii=False,default=str).encode()).hexdigest()
        with sqlite3.connect(self.db) as c: row=c.execute("SELECT value FROM responses WHERE key=?",(key,)).fetchone()
        if row:
            payload=json.loads(row[0]); payload["cached"]=True
            self.usage["cached_calls"]+=1; self.usage["cached_prompt_tokens"]+=payload.get("usage",{}).get("prompt_tokens",0); self.usage["cached_completion_tokens"]+=payload.get("usage",{}).get("completion_tokens",0)
            self.trace({"type":"cache_hit","model":model,"usage":payload.get("usage",{})})
            return payload
        maximum=_cost_for(_estimate_input_tokens(args),max_tokens)
        for attempt in range(5):
            try: reserved=_reserve(self.run_id,self.case_id,maximum)
            except BudgetCapReached as exc:
                self.trace({"type":"budget_refused","reason":str(exc),"maximum_call_cost_usd":maximum,"run_id":self.run_id,"case_id":self.case_id})
                raise
            start=time.monotonic()
            try:
                response=self.client.chat.completions.create(**args)
            except Exception as exc:
                elapsed=time.monotonic()-start; _settle(self.run_id,self.case_id,reserved,0.0,model,{},str(exc))
                self.trace({"type":"llm_retry","attempt":attempt+1,"error":str(exc),"latency_seconds":elapsed})
                if attempt==4: raise
                time.sleep(random.uniform(0,min(8,0.5*(2**attempt))))
                continue
            elapsed=time.monotonic()-start; choice=response.choices[0].message
            usage={"prompt_tokens":response.usage.prompt_tokens or 0,"completion_tokens":response.usage.completion_tokens or 0}
            actual=_cost_for(usage["prompt_tokens"],usage["completion_tokens"])
            _settle(self.run_id,self.case_id,reserved,actual,model,usage)
            payload={"content":choice.content,"tool_calls":[{"id":t.id,"name":t.function.name,"arguments":t.function.arguments} for t in (choice.tool_calls or [])],"finish_reason":response.choices[0].finish_reason,"usage":usage,"model":model,"cached":False,"latency_seconds":elapsed}
            self.usage["calls"]+=1; self.usage["prompt_tokens"]+=usage["prompt_tokens"]; self.usage["completion_tokens"]+=usage["completion_tokens"]; self.usage["latency_seconds"]+=elapsed; self.usage["cost_usd_estimate"]+=actual
            with sqlite3.connect(self.db) as c: c.execute("INSERT OR REPLACE INTO responses VALUES (?,?)",(key,json.dumps(payload)))
            self.trace({"type":"llm_call","request":{"model":model,"messages":messages,"tools":tools},"response":payload,"attempt":attempt+1,"reserved_max_cost_usd":round(reserved,8),"actual_cost_usd":round(actual,8)})
            return payload
        raise RuntimeError("LLM request failed after retries")

    def trace(self,item:dict[str,Any]):
        with self.trace_path.open("a",encoding="utf-8",newline="\n") as f: f.write(json.dumps(item,ensure_ascii=False,separators=(",",":")) + "\n")
