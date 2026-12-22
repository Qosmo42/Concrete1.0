import re
def generate(text,count,difficulty,competency):
    ss=[s.strip() for s in re.split(r"(?<=[.!?])\s+",text) if len(s.split())>=8]
    if not ss: ss=["Official statistics should use transparent and scientifically sound methods."]
    out=[]
    for i in range(count):
        s=ss[i%len(ss)]; words=re.findall(r"[A-Za-z][A-Za-z-]{4,}",s); key=max(words,key=len) if words else "statistics"
        q=re.sub(re.escape(key), "____", s, count=1, flags=re.I)
        opts=[key,"Random selection","File compression","Database backup"]
        out.append({"id":str(i+1),"question":f"Which option best completes the statement? {q}","options":opts,"answer":0,"explanation":f"The answer is grounded in the uploaded material: {s}","difficulty":difficulty if difficulty!="mixed" else ["easy","medium","hard"][i%3],"competency":competency})
    return out
