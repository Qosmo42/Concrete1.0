import json,re
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

def split_chunks(text,size=120):
    sentences=[x.strip() for x in re.split(r"(?<=[.!?])\s+",text) if x.strip()]
    out=[]
    cur=[]
    for s in sentences:
        cur.append(s)
        if len(" ".join(cur).split())>=size:
            out.append(" ".join(cur));cur=[]
    if cur: out.append(" ".join(cur))
    return out

def embed(texts):
    v=TfidfVectorizer(stop_words="english",ngram_range=(1,2),max_features=3000)
    matrix=v.fit_transform(texts)
    return v,matrix

def retrieve(question,documents,k=4):
    texts=[d[1] for d in documents]
    if not texts:return []
    v,m=embed(texts+[question])
    scores=cosine_similarity(m[-1],m[:-1]).ravel()
    idx=scores.argsort()[::-1][:k]
    return [(documents[i][0],documents[i][1],float(scores[i])) for i in idx]
