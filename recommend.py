import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer
from dataset import read
from privacy import mask
from functools import lru_cache

@lru_cache(maxsize=1)
def engine():
    tok=Tokenizer.from_file('../models/tokenizer.json')
    tok.enable_truncation(max_length=128)
    tok.enable_padding()
    config=ort.SessionOptions()
    config.intra_op_num_threads=2
    session=ort.InferenceSession('../models/model_quantized.onnx',config)
    def embed(texts):
        batch=tok.encode_batch(texts)
        data={k:np.array([getattr(x,prop) for x in batch],dtype=np.int64)
              for k,prop in zip(['input_ids','attention_mask','token_type_ids'],['ids','attention_mask','type_ids'])}
        vec=session.run(None,{x.name:data[x.name] for x in session.get_inputs()})[0]
        w=data['attention_mask'][:,:,None]
        mean=(vec*w).sum(axis=1)/w.sum(axis=1)
        return mean/np.maximum(np.linalg.norm(mean,axis=1,keepdims=True),1e-9)
    catalog={}
    for a,b in zip(read('events_dev'),read('labels_dev'),strict=True):
        assert a['event_id']==b['event_id']
        item={**a,**b,'input_text':mask(a['input_text'])}
        catalog.setdefault((a['title'],b['date']),item)
    items=list(catalog.values())
    return embed,items,embed([i['title']+' '+i['input_text'] for i in items])

def recommend(query,k=3):
    embed,items,v=engine()
    scores=v@embed([query])[0]
    ranked=sorted([dict(t,score=round(float(s),4)) for s,t in zip(scores,items)],key=lambda t:-t['score'])
    top=ranked[:k]
    fair=top.copy()
    if all(t['organizer_scale']!='small' for t in top):
        alt=next((t for t in ranked[k:] if t['organizer_scale']=='small' and t['score']>=max(.35,top[-1]['score']-.10)),None)
        if alt: fair[-1]=alt
    return top,fair
