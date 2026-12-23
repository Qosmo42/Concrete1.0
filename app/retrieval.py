"""Deterministic hybrid retrieval; optional semantic vectors are configured separately."""
import hashlib, math, re
from collections import Counter

STOP=set("a an and are as at be been being by can could did do does for from had has have how i in is it its me may of on or our please should tell than that the their them these they this those to us was were what when where which who why will with would you your about long much many get find show compare across both documents document files file difference between summarize summary over give explain term terms detail details key".split())
def tokens(text):
    return re.findall(r"[\w]+",text.casefold(),flags=re.UNICODE)

def terms(text):
    out=[]
    for word in tokens(text):
        if word in STOP or len(word)<2: continue
        # modest plural normalization, not a language model
        if word.endswith("s") and len(word)>4 and not word.endswith("ss"): word=word[:-1]
        out.append(word)
    return out

def hash_vector(text,dim=256):
    v=[0.0]*dim
    for token,n in Counter(terms(text)).items():
        h=hashlib.blake2b(token.encode(),digest_size=8).digest()
        i=int.from_bytes(h,"little")%dim; v[i]+=1+math.log(n)
    norm=math.sqrt(sum(x*x for x in v)) or 1
    return [x/norm for x in v]

def cosine(a,b):
    if len(a)!=len(b): return 0.0
    an=math.sqrt(sum(x*x for x in a)); bn=math.sqrt(sum(x*x for x in b))
    return sum(x*y for x,y in zip(a,b))/(an*bn) if an and bn else 0.0

def keyboard_query(question):
    return " ".join(dict.fromkeys(terms(question)))

def rank(question,rows,query_vector,semantic=False,traditional=False,remote_scores=None):
    q=set(terms(question))
    if not q: return []
    result=[]
    token_counts=[Counter(terms(row["text"])) for row in rows]
    mean_len=sum(sum(t.values()) for t in token_counts)/max(1,len(token_counts)) or 1
    df={word:sum(word in count for count in token_counts) for word in q}
    idf={word:math.log(1+(len(rows)-df[word]+.5)/(df[word]+.5)) for word in q}
    norm=sum(idf.values()) or 1
    for row,t in zip(rows,token_counts):
        shared=q & t.keys()
        coverage=len(shared)/len(q)
        dense=max(0.0,cosine(query_vector,row["vector"]))
        if remote_scores is not None and row["id"] in remote_scores: dense=max(0.0,remote_scores[row["id"]])
        # Okapi BM25 with length normalization, normalized to a bounded fusion feature.
        k1,b=1.5,.75
        lexical=sum(idf[x]*t[x]*(k1+1)/(t[x]+k1*(1-b+b*sum(t.values())/mean_len)) for x in shared)/(norm*(k1+1))
        score=dense if traditional else .48*coverage + .20*min(1,lexical) + .32*dense
        if shared or (semantic and dense>=.50):
            result.append({**row,"score":round(score,4),"coverage":coverage,"dense":dense})
    return sorted(result,key=lambda x:(-x["score"],x["id"]))
