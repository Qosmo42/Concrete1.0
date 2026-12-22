"""Post-hoc replay of original batch outputs, not an independent live evaluation."""
from dataset import read
from pathlib import Path
from live_ai import grounded
import json

def compare():
    articles={r['event_id']:r['input_text'] for r in read('events_test')}
    original={r['id']:r['pred'] for r in map(json.loads,Path('qwen.jsonl').read_text('utf8').splitlines())}
    reviewed={}
    for key,text in articles.items():
        args={k:str(original[key].get(k) or '') for k in ['fee','organizer']}
        v,_=grounded(text,args)
        fee=v['fee']
        if '低消' in fee: fee='minimum_purchase'
        if fee=='免費入場':fee='free'
        if fee=='AA制':fee='split_cost'
        reviewed[key]=dict(v,fee=fee.removesuffix('元'))
    totals={}
    for field in ('fee','organizer'):
        for method,preds in [('batch',original),('checked',reviewed)]:
            tp=fp=fn=0
            for r in read('labels_test'):
                p=str(preds[r['event_id']].get(field) or '').strip()
                y=r[field]
                tp+=int(bool(y) and p==y)
                fp+=int(bool(p) and p!=y)
                fn+=int(bool(y) and p!=y)
            totals[method+'_'+field]=dict(tp=tp,fp=fp,fn=fn,precision=round(tp/(tp+fp),3),recall=round(tp/(tp+fn),3))
    return totals

if __name__=='__main__':
    totals=compare()
    print(totals)
    Path('review_results.json').write_text(json.dumps(totals,indent=2),'utf8')
