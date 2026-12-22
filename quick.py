"""Qwen extracts task names from masked clauses. Rules verify explicit times."""
import re,json
from privacy import mask
from live_ai import model,lock

def numbers(s):
    digits='〇一二三四五六七八九'
    s=s.replace('兩','二').replace('零','〇')
    def number(m):
        x=m[0]
        if '十' in x:
            a,b=x.split('十',1)
            return str((digits.find(a) if a else 1)*10+(digits.find(b) if b else 0))
        return ''.join(str(digits.index(c)) for c in x)
    return re.sub(r'[〇一二三四五六七八九十]+(?=點|時|小時|分鐘)',number,s)

def timing(s,default_day=None):
    day=re.search(r'(?:星期|週|周)([一二三四五六日天])',s)
    d='一二三四五六日'.index(day[1].replace('天','日')) if day else default_day
    if re.search(r'下週|下星期|下周|明天|今天|後天|\d+[月/]',s): d=None
    x=numbers(s)
    duration=re.search(r'(\d+)\s*(?:個)?(小時|分鐘)',x)
    length=int(duration[1])*(60 if duration[2]=='小時' else 1) if duration else None
    times=[]
    pm=False
    for match in re.finditer(r'(早上|上午|中午|下午|傍晚|晚上|晚間)?\s*(\d{1,2})(?:點(半|\d{1,2}分?)?|[:：](\d{2}))',x):
        period,h,part,minute=match.groups()
        if period: pm=period in ('下午','傍晚','晚上','晚間','中午')
        hour=int(h)
        if pm and hour<12: hour+=12
        m=30 if part=='半' else int((part or minute or '0').rstrip('分'))
        if hour<24 and m<60: times.append(hour*60+m)
    flex=bool(re.search('前完成|之前|截止|找時間|彈性|安排|抽空',s)) or not times
    if len(times)>=2 and times[1]>times[0] and not flex:length=times[1]-times[0]
    return dict(day=d,fixed=not flex,at=times[0] if times and (not flex or len(times)>1) else None,
                minutes=length,due=times[-1] if flex and times else None)

def parse_tasks(text,keywords):
    if not 1<=len(text.strip())<=240: raise ValueError('請輸入 1 到 240 字')
    safe=mask(text.strip(),keywords)
    parts=[p.strip() for p in re.split(r'[。；;\n]|[，,](?!\s*(?:大概|大約|約|歷時|為期))|還有|另外',safe) if p.strip()]
    if not 1<=len(parts)<=5: raise ValueError('請一次輸入 1 至 5 件事，用分號隔開。')
    prompt='請逐句提取簡短任務名稱，順序不變，不要時間、日期或解釋。只回答 JSON。範例：["週一上午九點上課","週五下午三點社團開會"] 回答 {"names":["上課","社團開會"]}'
    with lock:
        answer=model().create_chat_completion(messages=[dict(role='system',content=prompt),dict(role='user',content=json.dumps(parts,ensure_ascii=False))],temperature=0,max_tokens=160,response_format={'type':'json_object','schema':{'type':'object','properties':{'names':{'type':'array','items':{'type':'string'},'minItems':len(parts),'maxItems':len(parts)}},'required':['names']}})
    try:names=json.loads(answer['choices'][0]['message']['content'])['names']
    except (KeyError,TypeError,ValueError):names=[]
    rows=[]
    day=None
    for i,p in enumerate(parts):
        t=timing(p,day)
        day=t['day']
        name=names[i] if isinstance(names,list) and len(names)==len(parts) else ''
        valid=isinstance(name,str) and name.strip() and len(name)<=40 and name.strip() in p
        rows.append(dict(t,name=name.strip() if valid else p[:80],source=p,ai=bool(valid)))
    return rows
