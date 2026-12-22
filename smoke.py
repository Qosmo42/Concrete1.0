"""Run against a live local service."""
import json
import sys
import urllib.request as http
from concurrent.futures import ThreadPoolExecutor
from urllib.error import HTTPError

url=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8000'


def call(path,data=None):
    raw=json.dumps(data).encode() if data is not None else None
    req=http.Request(url+path,raw,{'Content-Type':'application/json'})
    with http.urlopen(req,timeout=10) as r:
        return json.load(r)


assert call('/health')['status']=='ok'
cases=[{k:v for k,v in c.items() if k not in ('label','domain','expected_decision')} for c in call('/api/v1/presets')]
expected=['reject', 'approve', 'request_info', 'escalate', 'reject', 'approve', 'request_info', 'reject', 'reject', 'approve', 'reject']


def exercise(i):
    idx=i%len(cases)
    result=call('/api/deception-challenge',cases[idx])
    assert result['decision']==expected[idx]
    return result


with ThreadPoolExecutor(8) as pool:
    results=list(pool.map(exercise,range(100)))
assert results[0]==call('/api/v1/decide',cases[0])
assert results[1]==call('/api/v1/counterfactual',cases[1])
bundle=dict(packet=cases[0],result=results[0])
assert call('/api/v1/verify',bundle)['matches_replay']
results[0]['decision']='approve'
assert not call('/api/v1/verify',bundle)['matches_replay']
for bad,status in [([],400),({'large':'x'*530000},413)]:
    try:
        call('/api/v1/decide',bad)
        raise AssertionError()
    except HTTPError as e:
        assert e.code==status
print('100 replay requests passed, plus aliases, tamper check and malformed inputs.')
