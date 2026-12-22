"""Offline Qwen batch. Only reads masked synthetic test posts."""
import json
from pathlib import Path
from llama_cpp import Llama
from dataset import read
from privacy import mask

model=Llama(model_path='../models/qwen.gguf',n_ctx=1024,n_threads=4,verbose=False,seed=42)
prompt="""抽取活動資料，只回傳JSON。未知填空字串，不猜測。日期採最新日期，今天2026-12-14週一，這週六19日，下週六26日。時間用24小時制。免費填free，低消填minimum_purchase，AA填split_cost，材料費不定填variable_material_cost，票價只填數字。邀請者未必是主辦。摘要用一句中文提示。
例：2026/12/19 14:00-16:00，星紙創作小組主辦，報名費300元。
{"date":"2026-12-19","time":"14:00-16:00","fee":"300","organizer":"星紙創作小組","summary":"需報名，費用300元。"}"""
out=Path('qwen.jsonl')
done={json.loads(l)['id'] for l in out.read_text('utf8').splitlines()} if out.exists() else set()
for row in read('events_test'):
    key=row['event_id']
    if key in done: continue
    assert row['source_type']=='simulated'
    response=model.create_chat_completion(messages=[dict(role='system',content=prompt),dict(role='user',content=mask(row['input_text']))],temperature=0,max_tokens=120,response_format={'type':'json_object'})
    raw=response['choices'][0]['message']['content']
    try:
        obj=json.loads(raw)
        assert isinstance(obj,dict)
    except (ValueError,AssertionError): obj={'invalid':raw}
    with out.open('a',encoding='utf8') as f:
        print(json.dumps(dict(id=key,pred=obj),ensure_ascii=False),file=f)
