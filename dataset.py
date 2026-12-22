"""Reproducible synthetic stress set. No real attendees."""
import csv, random, hashlib
from pathlib import Path

def read(name):
    with open(name+'.csv',encoding='utf-8-sig') as f:
        return list(csv.DictReader(f))

def verify(split,n):
    a,b=[read(k+'_'+split) for k in ('events','labels')]
    ids=[f'{split.upper()}{i:03}' for i in range(1,n+1)]
    for rows,kind,fields in [(a,'events','event_id split source_type title input_text published_date retrieved_date source_url'),(b,'labels','event_id date time fee organizer organizer_scale annotation_notes review_status')]:
        raw=Path(kind+'_'+split+'.csv').read_bytes()
        assert raw.startswith(b'\xef\xbb\xbf') and list(rows[0])==fields.split()
        assert [x['event_id'] for x in rows]==ids
        print(kind,split,len(rows),hashlib.sha256(raw).hexdigest()[:12])
    assert all(x['review_status']=='pending_group_review' for x in b)
    assert len({(x['title'],y['date']) for x,y in zip(a,b)})==n

def create():
    rng=random.Random(1218)
    events,labels=[],[]
    for i in range(80):
        key=f'TEST{i+1:03}'
        topic='音樂 攝影 手作 桌遊 程式 路跑 市集 插畫 閱讀 舞蹈'.split()[i%10]
        name='河岸 松林 暖冬 港邊 星夜 廣場 山城 校園'.split()[i//10]+topic+'交流會'
        org=rng.choice('白浪 林間 青鳥 風港 夏日 月光 晨星'.split())+topic+rng.choice(['社','協會','中心'])
        d=rng.choice([19,20,26,27])
        h=rng.randint(13,19)
        t=f'{h}:00-{h+2}:00'
        date=f'2026-12-{d}'
        j=i//10
        if j==0: when=f'{date} {t}'
        elif j==1: when=f'民國115年12月{d}日，下午{h-12}點到{h-10}點'
        elif j==2: when=('這週' if d<21 else '下週')+('六' if d in (19,26) else '日')+' '+t
        elif j==3: when=f'原訂12/16，改到2026/12/{d} {t}'
        elif j==4: when=f'2026年12月{d}日，時間另行公告'; t=''
        elif j==5: when=f'日期未定，預計 {t} 舉辦'; date=''
        elif j==6: when=f'2026/12/{d} {h}:00集合，結束待定'; t=t[:5]
        else: when=f'12月{d}日（2026年）{t.replace("-", "至")}'
        fee,val=rng.choice([('低消一杯','minimum_purchase'),('免費試吃，門票另議',''),('不收費','free'),('每人150元','150'),('入場免費','free'),('AA制','split_cost'),('票價待定',''),('材料費依選擇而定','variable_material_cost')])
        who=rng.randrange(4)
        by=[f'主辦：{org}',f'由{org}主辦',f'{org}邀你來玩（主辦單位未公布）',f'承辦單位另定，主辦為{org}'][who]
        parts=[when,fee,by]
        rng.shuffle(parts)
        events.append([key,'test','simulated',name,name+'。'+'。'.join(parts)+'。','2026-12-14','',''])
        labels.append([key,date,t,val,'' if who==2 else org,rng.choice(['small','large','unknown']),f'合成格式{j+1}，邀請者不推定為主辦','pending_group_review'])
    for k,rows in [('events',events),('labels',labels)]:
        with open(k+'_test.csv','x',encoding='utf-8-sig',newline='') as f:
            w=csv.writer(f)
            w.writerow(read(k+'_dev')[0])
            w.writerows(rows)

if __name__=='__main__':
    verify('dev',20)
    if not Path('events_test.csv').exists(): create()
    verify('test',80)
