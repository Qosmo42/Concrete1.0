// The landing page and header menu share one reading order.
export const blocks = [
  {id:'adrs', href:'#adrs', title:'ADRS & hashes', description:'Trace a single hash', path:'both'},
  {id:'wots', href:'#wots-c', title:'WOTS+C', description:'Sign with 32 chains', path:'stateful'},
  {id:'fxmss', href:'#fxmss', title:'FXMSS', description:'Build a tree of keys', path:'stateful'},
  {id:'fors', href:'#fors', title:'FORS', description:'Pick one leaf per tree', path:'stateless'},
  {id:'wots-tw', href:'#wots-tw', title:'WOTS-TW', description:'Add a checksum', path:'stateless'},
  {id:'hypertree', href:'#hypertree', title:'Hypertree', description:'Link five tree layers', path:'stateless'},
] as const

export function BlockMark({ id }: { id: string }) {
  const tree = id === 'fxmss'
  const tw = id === 'wots-tw'
  return <svg viewBox="0 0 36 30" width="36" height="30" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
    {id === 'adrs' ? <g strokeLinecap="round" strokeLinejoin="round">
      {[3,11,19,27].map(x=><rect key={x} x={x} y="4" width="6" height="6" rx="1" fill={x===19?'currentColor':'none'}/>)}
      <path d="M6 10C6 16 18 13 18 19M14 10Q14 14 18 19M22 10Q22 14 18 19M30 10C30 16 18 13 18 19"/>
      <rect x="12" y="19" width="12" height="7" rx="2"/>
    </g> : id === 'fors' ? <g strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 15Q6 11 18 6V15M30 15Q30 11 18 6"/>
      {[6,18,30].map(x=><g key={x} transform={`translate(${x} 15)`}>
        <path d="M-4 10 0 0 4 10"/>
        <circle r="1.8" fill="var(--paper)"/>
      </g>)}
      <rect x="14" y="3" width="8" height="4" rx="1" fill="currentColor"/>
    </g> : id === 'hypertree' ? <g strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 26l5-5 5 5m6 0 5-5 5 5M10 21l4-4m12 4-4-4M9 17l5-5 4 5 4-5 5 5M14 12V8l4-4 4 4v4"/>
      {[[10,21],[26,21],[18,4],[14,12],[22,12]].map(([x,y],i)=>
        <circle key={i} cx={x} cy={y} r={1.8} fill={i===2 ? 'currentColor' : 'var(--paper)'}/>)}
    </g> : tree ? <>
      <path d="M3 24 8 14 13 24 M8 14 18 5 28 14 M23 24 28 14 33 24" />
      {[[3,24],[13,24],[23,24],[33,24],[8,14],[28,14],[18,5]].map(([x,y], i) =>
        <circle key={i} cx={x} cy={y} r={i === 6 ? 3 : 2} fill={i === 6 || i === 2 ? 'currentColor' : 'var(--paper)'}/>)}
    </> : (tw ? [3,10,17,27] : [6,15,24]).map((y,i) =>
      <g key={i}>
        <path d={`M4 ${y}h27`}/>
        {[2,11,20,29].map((x,j) => <rect key={x} x={x} y={y-2} width="5" height="4" rx=".8"
          fill={j === [1,2,0,3][i] ? 'currentColor' : 'var(--paper)'}/>)}
      </g>)}
  </svg>
}
