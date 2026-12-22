import re,json
from pathlib import Path
from planner import plan
from recommend import recommend
from dataset import read,verify
from privacy import mask

def regex(s):
    def find(p):
        x=re.search(p,s)
        return x[1] if x else ''
    date=find(r'(2026[-/]\d\d[-/]\d\d)').replace('/','-')
    time=find(r'(\d\d:\d\d(?:[-至]\d\d:\d\d)?)').replace('至','-')
    fee=find(r'(\d+)元')
    for term,value in [('低消','minimum_purchase'),('AA','split_cost'),('免費','free'),('不收費','free')]:
        if term in s: fee=value; break
    org=find(r'主辦[：為]([^。，]+)') or find(r'由([^。，]+)主辦')
    return dict(date=date,time=time,fee=fee,organizer=org)

def extraction():
    rows=read('events_test')
    predictions={r['event_id']:regex(mask(r['input_text'])) for r in rows}
    qwen={r['id']:r['pred'] for r in map(json.loads,Path('qwen.jsonl').read_text('utf8').splitlines())}
    assert predictions.keys()==qwen.keys()
    labels=read('labels_test')
    totals={}
    errors=[]
    for method,preds in [('Regex',predictions),('Qwen',qwen)]:
        totals[method]={}
        for k in ('date','time','fee','organizer'):
            tp=fp=fn=0
            for r in labels:
                key=r['event_id']
                y=r[k]
                val=preds[key].get(k)
                x='' if val is None else str(val).strip()
                if x==y:
                    tp+=int(bool(y))
                    continue
                fp+=int(bool(x))
                fn+=int(bool(y))
                errors.append([method,key,k,y,x])
            totals[method][k]=[tp,fp,fn,round(100*tp/max(1,tp+fp),1),round(100*tp/max(1,tp+fn),1)]
    Path('errors.json').write_text(json.dumps(errors,ensure_ascii=False,indent=1),'utf8')
    return totals

def task(name,h,d,end,fixed=False,urgent=True,day=0):
    return dict(name=name,minutes=d,priority=3,urgent=urgent,fixed=fixed,to=day*1440+end*60,**{'from':day*1440+h*60})

def scenarios():
    cases={
    '期末考前':[task('統計',8,120,12),task('英文',8,90,12),task('考試',13,120,15,True,False)],
    '期末趕件':[task('報告',20,120,23),task('複習',20,90,23)],
    '社團彩排':[task('佈置',13,60,16),task('彩排',15,120,17,True,False),task('檢討',17,60,19)],
    '社團晚會':[task('晚會',19,180,22,True,False),task('收拾',22,60,24)],
    '休閒週六':[task('慢跑',6,60,10,False,False,5),task('市集',10,120,12,True,False,5)],
    '休閒週日':[task('攝影',15,120,17,True,False,6),task('散步',14,90,19,False,False,6)]}
    out={}
    for name,ts in cases.items():
        result=plan(ts)
        rows=result['rows']
        assert result['optimal']
        assert all(b['start']>=a['end']+30 for a,b in zip(rows,rows[1:]))
        for x in rows:
            assert x['from']<=x['start'] and x['end']<=x['to']
            assert x['end']-x['start']==x['minutes']
            assert x['start']%1440>=420 and x['end']<=x['start']//1440*1440+1380
        assert all(any(x['name']==t['name'] and x['start']==t['from'] for x in rows) for t in ts if t['fixed'])
        out[name]=dict(urgent=[sum(t['urgent'] for t in group) for group in [rows,ts]],**result)
    return out

def privacy():
    tests=[('姓名：測試乙','測試乙'),('學號：TEST999','TEST999'),('虛構大學資工系','虛構大學資工系'),('電話 0900-000-000','0900-000-000'),('test@example.invalid','test@example.invalid'),('和虛構甲同行','虛構甲'),('聯絡人：範例丙','範例丙'),('公司：假想商社','假想商社'),('個人ID：X77','X77'),('寄給demo@example.invalid','demo@example.invalid')]
    missed=[s for s,v in tests if v in mask(s,['虛構大學資工系','假想商社'])]
    safe=['主辦：星紙創作小組','12/19 免費入場','交通 30 分鐘','攝影社']
    return dict(total=len(tests),missed=missed,over=[s for s in safe if mask(s)!=s])

def ranking():
    truth={'插畫':[6],'音樂':[1,3,14],'攝影':[9,16],'桌遊':[13],'程式':[7],'音樂市集':[1,3,14,17]}
    def measure(xs):
        ids=[int(t['event_id'][3:]) for t in xs]
        return dict(ids=ids,hits=sum(i in relevant for i in ids),small=sum(t['organizer_scale']=='small' for t in xs),scores=[t['score'] for t in xs])
    out={}
    for q,relevant in truth.items():
        out[q]=[measure(xs) for xs in recommend(q)]
    return out

if __name__=='__main__':
    verify('dev',20)
    verify('test',80)
    stats=dict(extraction=extraction(),privacy=privacy(),ranking=ranking(),scenarios=scenarios())
    Path('results.json').write_text(json.dumps(stats,ensure_ascii=False,indent=2),'utf8')
    print(stats['extraction'])
