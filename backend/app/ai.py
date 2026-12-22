import json,re,httpx
from .config import settings
def local_answer(question,contexts):
    words=set(re.findall(r"[A-Za-z]{4,}",question.lower()))
    ranked=[]
    for title,text,score in contexts:
        sentences=re.split(r"(?<=[.!?])\s+",text)
        hits=[s for s in sentences if len(words.intersection(set(re.findall(r"[A-Za-z]{4,}",s.lower()))))>=1]
        ranked.extend((score,s,title) for s in hits[:3])
    ranked.sort(reverse=True)
    answer=" ".join(x[1] for x in ranked[:5])
    if not answer: answer="I could not find sufficient evidence in the indexed learning materials."
    return {"answer":answer,"sources":[{"material":x[2],"relevance":round(x[0],3)} for x in ranked[:5]]}
async def llm_answer(question,contexts):
    if settings.ai_provider!="openai_compatible" or not settings.ai_api_key or not settings.ai_base_url:
        return local_answer(question,contexts)
    context="\n\n".join(f"SOURCE: {t}\n{text}" for t,text,_ in contexts)
    payload={"model":settings.ai_model,"messages":[{"role":"system","content":"Answer only from supplied sources. If unsupported, say so. Cite sources by name."},{"role":"user","content":f"Question: {question}\n\nSources:\n{context}"}],"temperature":0.2}
    async with httpx.AsyncClient(timeout=30) as c:
        r=await c.post(settings.ai_base_url.rstrip("/")+"/chat/completions",headers={"Authorization":f"Bearer {settings.ai_api_key}"},json=payload)
        r.raise_for_status(); d=r.json()
    return {"answer":d["choices"][0]["message"]["content"],"sources":[{"material":x[0],"relevance":round(x[2],3)} for x in contexts]}
