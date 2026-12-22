"""Opt-in refresh of Taiwan Ministry of Culture concert listings, dataset 6013."""
from datetime import date,datetime
from urllib.request import urlopen
from urllib.parse import urlparse
from time import monotonic
from threading import Lock
import json,ssl,truststore
from privacy import mask

URL='https://cloud.culture.tw/frontsite/trans/SearchShowAction.do?method=doFindTypeJ&category=17'
DATASET='https://data.gov.tw/dataset/6013'
mutex=Lock()
latest=None

def parse(records,today):
    unique={}
    for item in records:
        title=mask(str(item.get('title') or '').strip())[:100]
        url=item.get('sourceWebPromote') or ''
        if not title: continue
        if not url.startswith(('https://','http://')) or not urlparse(url).hostname:
            url=DATASET
        for slot in item.get('showInfo') or []:
            try:
                start=datetime.fromisoformat(slot['time'].replace('/','-'))
                end=datetime.fromisoformat(slot['endTime'].replace('/','-'))
            except (ValueError,KeyError,AttributeError,TypeError):
                continue
            if start.date()<today or start.date()!=end.date() or end<=start: continue
            place=mask(str(slot.get('locationName') or ''))[:75]
            day=start.date().isoformat()
            hours=f'{start:%H:%M}-{end:%H:%M}'
            key=(title,day,hours,place)
            if key in unique: continue
            unique[key]=dict(title=title,date=day,time=hours,source_type='open_data',
                input_text=f'{day} {hours}。{place}。',organizer_scale='unknown',
                source_url=url,retrieved_date=today.isoformat(),published_date='',
                event_id=f'MOC{len(unique)+1}',dataset=DATASET)
    return sorted(unique.values(), key=lambda x:(x['date'],x['time']))[:60]

def concerts():
    global latest
    with mutex:
        if latest and monotonic()-latest[0]<900: return latest[1]
        try:
            with urlopen(URL,timeout=10,context=truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT)) as response:
                payload=json.loads(response.read(4000000))
            result=parse(payload,date.today())
        except (OSError,ValueError,AttributeError,TypeError) as e:
            raise ValueError('目前無法更新文化部資料。仍可瀏覽原有活動或自行貼文。') from e
        if not result: raise ValueError('本次沒有取得日期與起訖完整的單日場次。')
        latest=(monotonic(),result)
        return result
