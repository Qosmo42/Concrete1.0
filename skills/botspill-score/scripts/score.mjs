import {readFileSync} from 'node:fs'
import {createScore, assessment, levers} from './rubric.mjs'

const path=process.argv[2]
if(!path) throw Error('Pass a JSON file containing one pitch or a list of pitches.')
const data=JSON.parse(readFileSync(path,'utf8'))
const rows=Array.isArray(data)?data:[data]
if(!rows.length) throw Error('No pitches to score.')
const now=Date.now()
const result=rows.map((r,i)=>{
  if(!r.title?.trim()) throw Error('Missing title for row '+(i+1))
  if(!r.at && !r.example) throw Error('Include an observation timestamp with timezone in at.')
  if(r.at && (!/(Z|[+-]\d\d:\d\d)$/.test(r.at)||!Number.isFinite(Date.parse(r.at))||Date.parse(r.at)>now+60000)) throw Error('Check observation timestamp for '+r.title)
  const score=createScore(r,r.at||new Date(now).toISOString())
  const a=assessment({account:'bot',status:'review',conceptScore:score},now)
  return {title:r.title,at:score.at,example:r.example===true,decision:a.decision,hold:a.hold,value:score.value,reach:a.reach,follow:a.points.follow,total:a.total,points:a.points,primary:score.primary,checks:Object.fromEntries(levers.map(({key})=>[key,score[key]])),next:score.next}
})
const eligible=result.filter(x=>x.decision==='Prioritise'&&!x.example)
const top=key=>eligible.length?eligible.filter(x=>x[key]===Math.max(...eligible.map(v=>v[key]))).map(x=>x.title):[]
console.log(JSON.stringify({reachLeaders:top('reach'),followLeaders:top('follow'),pitches:result.sort((a,b)=>b.total-a.total)},null,2))
