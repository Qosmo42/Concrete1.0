'use strict'
// Keep instant feedback independent of model/network latency. CP-SAT validates the final week.
function conflict(candidate,others,wake,bed,gap){
 const day=Math.floor(candidate.from/1440)*1440
 const begin=day+wake,limit=day+bed
 if(!Number.isFinite(begin+limit)||wake>=bed)return {message:'起床時間必須早於就寢時間。'}
 if(!candidate.fixed)return null
 const start=candidate.from,end=start+candidate.minutes
 const fixed=others.filter(x=>x.fixed)
 let message=start<begin||end>limit?'超出清醒時間 '+time(begin)+'–'+time(limit)+'。':''
 for(const other of fixed){
  const a=other.from,b=a+other.minutes
  const overlap=Math.min(end,b)-Math.max(start,a)
  if(overlap<=-gap)continue
  message='與「'+other.name+'」'+time(a)+'–'+time(b)+(overlap>0?' 重疊 '+overlap+' 分鐘。':' 交通緩衝不足，還差 '+(gap+overlap)+' 分鐘。')
  break
 }
 if(!message)return null
 // Do not shift an external event to a time that was never advertised.
 if(candidate.event)return {message:message+'請先調整既有行程，活動時間不會自動變更。'}
 const available=x=>x>=begin&&x+candidate.minutes<=limit&&fixed.every(t=>x>=t.from+t.minutes+gap||x+candidate.minutes+gap<=t.from)
 const possible=[begin,...fixed.map(t=>t.from+t.minutes+gap)].filter(available).sort((a,b)=>a-b)
 return {message,next:possible.find(x=>x>=start)??possible.at(-1)}
}
function checkTask(t,index=-1){
 return conflict(t,tasks().filter((_,i)=>i!==index),mins(value('wake')),mins(value('bed')),+value('gap'))
}
function readTask(){
 const fixed=!!$('kind').selectedIndex,d=$('day').selectedIndex*1440,from=d+mins(value('from')),minutes=+value('duration'),to=fixed?from+minutes:d+mins(value('to'))
 if(!value('from')||d<0||(!fixed&&!value('to'))||!Number.isInteger(minutes)||minutes<=0||to<=from||to>=d+1440)throw Error('請確認日期、時長和同一天的起訖時間。')
 return {source:tasks()[edit]?.source,name:value('name').trim(),fixed,from,minutes,to,priority:+value('priority'),urgent:!fixed&&$('urgent').checked,event:fixed&&!!tasks()[edit]?.event}
}
function inspect(){
 $('alternative').hidden=true
 $('save').disabled=false
 try{
  const t=readTask(),bad=checkTask(t,edit)
  $('problem').textContent=bad?.message||''
  if(!bad)return t
  $('save').disabled=true
  if(bad.next!=null){
   $('alternative').hidden=false
   $('alternative').textContent='改用空檔 '+time(bad.next)+'–'+time(bad.next+t.minutes)
   $('alternative').onclick=()=>{$('from').value=time(bad.next);inspect()}
  }
 }catch(e){$('problem').textContent=e.message;$('save').disabled=true}
}
function exportWeek(rows){
 if(!rows.length)return
 const stamp=n=>shift(week,Math.floor(n/1440)).replaceAll('-','')+'T'+time(n).replace(':','')+'00'
 const now=new Date().toISOString().replace(/[-:]/g,'').slice(0,15)+'Z'
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Liubai//TW//ZH']
 for(const t of rows){
  const title=t.name.replaceAll('\\','\\\\').replaceAll(';','\\;').replaceAll(',','\\,').replace(/[\r\n]+/g,' ')
  lines.push('BEGIN:VEVENT','UID:'+crypto.randomUUID()+'@liubai.local','DTSTAMP:'+now,'DTSTART;TZID=Asia/Taipei:'+stamp(t.start),'DTEND;TZID=Asia/Taipei:'+stamp(t.end),'SUMMARY:'+title,'END:VEVENT')
 }
 lines.push('END:VCALENDAR','')
 const url=URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/calendar;charset=utf-8'}))
 const a=document.createElement('a');a.href=url;a.download='留白-'+week+'.ics';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)
}
