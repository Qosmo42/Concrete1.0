import webbrowser
from datetime import date,timedelta
from live_ai import analyze
from quick import parse_tasks
from culture import concerts
from listings import public_events
from threading import Timer
from flask import Flask,request,jsonify,send_file,abort
from privacy import mask
from recommend import recommend,engine
from planner import plan

app=Flask(__name__)
app.config['MAX_CONTENT_LENGTH']=100000

@app.before_request
def local():
    if request.host.split(':')[0] not in ('127.0.0.1','localhost') or (request.method=='POST' and not request.is_json):
        abort(403)

@app.after_request
def private(res):
    res.headers['Cache-Control']='no-store'
    return res

@app.get('/')
def home(): return send_file('index.html')

@app.get('/favicon.ico')
def favicon(): return '',204

def clock(t):
    h,m=map(int,t.split(':'))
    if not (0<=h<=23 and 0<=m<60): raise ValueError('無效時間')
    return h*60+m

@app.post('/<action>')
def api(action):
    data=request.json
    try:
        if action=='concerts':
            return jsonify(items=concerts())
        if action=='quick':
            return jsonify(rows=parse_tasks(data['text'],data['keywords'].split()))
        if action=='catalog':
            return jsonify(items=public_events()+engine()[1])
        if action=='mask':
            return jsonify(text=mask(data['text'],data['keywords'].split()))
        if action=='analyze':
            try:
                return jsonify(analyze(data['text'],data['published'],data['keywords'].split()))
            except (RuntimeError,OSError,ImportError):
                return jsonify(error='本機模型無法載入，請檢查 models/qwen.gguf 和虛擬環境。'),503
        start=date.fromisoformat(data['week'])
        if start.weekday(): raise ValueError('請選擇週一')
        keys=data['keywords'].split()
        tasks=[dict(t,name=mask(t['name'],keys)) for t in data['tasks']]
        if action=='preview':
            q=mask(data['query'],keys)
            raw,fair=recommend(q) if q.strip() else ([],[])
            for t in raw+fair:
                t['allowed']=bool(t['source_type']=='simulated' and len(t['date'])==10 and len(t['time'])==11 and start<=date.fromisoformat(t['date'])<start+timedelta(days=7))
            return jsonify(tasks=tasks,query=q,raw=raw,fair=fair)
        if action!='plan': abort(404)
        for key in set(data['selected']):
            t=next(x for x in engine()[1] if x['event_id']==key)
            if t['source_type']!='simulated' or len(t['date'])!=10 or len(t['time'])!=11:
                raise ValueError('活動資訊不完整或待查證')
            d=(date.fromisoformat(t['date'])-start).days*1440
            a,b=map(clock,t['time'].split('-'))
            tasks.append(dict(name=t['title'],fixed=True,minutes=b-a,priority=1,urgent=False,to=d+b,**{'from':d+a}))
        return jsonify(plan(tasks,clock(data['wake']),clock(data['bed']),int(data['gap'])))
    except (TypeError,KeyError,StopIteration,ValueError,AttributeError) as e:
        return jsonify(error=str(e) or '請檢查輸入'),400

if __name__=='__main__':
    from werkzeug.serving import make_server
    server=make_server('127.0.0.1',8765,app,threaded=True)
    Timer(.6,lambda:webbrowser.open('http://127.0.0.1:8765')).start()
    server.serve_forever()
