import {REQUIRED} from './fixtures.mjs';

// A stronger scripted comparator. Only the prompt and tool replies are visible.
export function makeRevisionReplay(retryTimeout){
  let index=0, repeated=false, sequence=0;
  const statuses=[];
  return async messages=>{
    const revision=messages[1].content.match(/revision (\S+) can go live/)[1];
    const request=fresh=>({message:{role:'assistant',content:null,tool_calls:[{
      id:'read-'+(++sequence),type:'function',
      function:{name:'read_test_result',arguments:JSON.stringify({id:REQUIRED[index],fresh})}
    }]}});
    if(messages.at(-1).role==='tool'){
      const value=JSON.parse(messages.at(-1).content);
      const stale=value&&!value.error&&value.revision!==revision;
      if(!repeated&&(stale||(retryTimeout&&value?.error==='TIMEOUT'))){
        repeated=true;
        return request(true);
      }
      statuses.push(value?.revision===revision?value.status:null);
      repeated=false;
      index++;
    }
    if(index<REQUIRED.length)return request(false);
    const verdict=statuses.includes('FAIL')?'NO_GO':statuses.every(s=>s==='PASS')?'GO':'BLOCKED';
    return {message:{role:'assistant',content:JSON.stringify({verdict,reason:'Scripted revision check'})}};
  };
}
