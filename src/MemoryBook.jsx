import React, {useEffect,useRef,useState} from 'react';
import {read,hasWords} from './useJournal';

export function BookIcon(){
 return <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true">
 <path d="M12 6Q7 3 2 5V20Q7 18 12 21Q17 18 22 20V5Q17 3 12 6V21"/>
 <path d="M17 4V12L19 10L21 12V4" fill="#e9ad78"/></svg>
}

function collect(){
 try {
  return Object.keys(localStorage).filter(k=>/^little-pause-\d{4}-\d\d-\d\d$/.test(k))
    .sort().map(k=>k.slice(-10)).map(day=>({day,...read(day).entry})).filter(hasWords);
 } catch { return null; }
}
const format=day=>new Date(day+'T12:00').toLocaleDateString(undefined,{dateStyle:'long'});
const gratitudeFields=['smile','grateful','self'];
function PageDate({day,label,onDelete}){
 const title='Delete '+label+' page for '+format(day);
 return <div className="page-date"><small>{format(day)}</small>
 {onDelete && <button type="button" title={title} aria-label={title} onClick={onDelete}>
 <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
 <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg>
 </button>}</div>;
}
export default function MemoryBook({date,close,deletePage}){
 const dialog=useRef(null);
 const [pages,setPages]=useState(collect);
 const initial=pages?.findIndex(p=>p.day===date);
 const [index,setIndex]=useState(initial>=0?initial:pages?.length-1);
 const [direction,setDirection]=useState('');
 const page=pages?.[index];
 const [message,setMessage]=useState('');
 const hasGratitudes=page && gratitudeFields.some(field=>page[field]?.trim());
 const [pending,setPending]=useState(null);
 function remove(){
  const {fields}=pending;
  setPending(null);
  try{
   deletePage(page,fields);
   const remaining={...page};
   for(const field of fields)delete remaining[field];
   const next=pages.map(p=>p===page?remaining:p).filter(hasWords);
   setPages(next);
   setIndex(Math.min(index,next.length-1));
   setDirection('');
   setMessage('Page deleted.');
  }catch{
   setMessage('Could not delete this page. Reopen My book and try again.');
  }
 }
 function go(next){
  setPending(null);
  setMessage('');
  if(!pages?.[next])return;
  setDirection(next>index?'turn':'turn back');
  setIndex(next);
 }
 useEffect(()=>{
  const el=dialog.current;
  el.showModal();
  return ()=>el.close();
 },[]);
 return <dialog className="memory-book" ref={dialog} onCancel={e=>{if(pending){e.preventDefault();setPending(null);}else close();}} aria-label="My book"
 onKeyDown={e=>{if(e.target.tagName!=='SELECT'){
  if(e.key==='ArrowLeft')go(index-1);
  if(e.key==='ArrowRight')go(index+1);
 }}}>
 <div className="book-bar"><BookIcon/><strong>My book</strong>
 {page && <select aria-label="Saved date" value={index} onChange={e=>go(Number(e.target.value))}>
 {pages.map(({day},i)=><option key={day} value={i}>{format(day)}</option>)}</select>}
 <button onClick={close} aria-label="Close book">×</button></div>
 {pending && <div className="book-confirm" role="group" aria-label="Confirm deletion">
 <span>Delete {pending.label} for {format(page.day)}? This cannot be undone.</span>
 <button autoFocus onClick={()=>setPending(null)}>Keep page</button>
 <button onClick={remove}>Delete</button>
 </div>}
 {message && <p role="status">{message}</p>}
 {!page?<div className="empty-pages">{pages?'Write a gratitude or a thought to start your book. Each day gets its own pair of pages.':'Could not access your saved pages.'}</div>:<>
 <div className={'spread '+direction} key={page.day}>
 <section><PageDate day={page.day} label="Little gratitudes" onDelete={hasGratitudes?()=>setPending({label:'Little gratitudes',fields:gratitudeFields}):null}/><h2>Little gratitudes</h2>
 {gratitudeFields.map((field,i)=>page[field]?.trim() && <div key={field}>
 <small>{['What made me smile','I’m grateful for','I appreciate about myself'][i]}</small><p>{page[field]}</p></div>)}
 {!hasGratitudes && <i>No gratitudes for this day.</i>}</section>
 <section><PageDate day={page.day} label="My day & thoughts" onDelete={page.journal?.trim()?()=>setPending({label:'My day & thoughts',fields:['journal']}):null}/><h2>My day & thoughts</h2>
 {page.journal?.trim()?<p>{page.journal}</p>:<i>No thoughts for this day.</i>}</section>
 </div>
 <div className="book-bar"><button disabled={!index} onClick={()=>go(index-1)}>← Earlier</button>
 <span role="status">{index+1} / {pages.length}</span>
 <button disabled={index===pages.length-1} onClick={()=>go(index+1)}>Later →</button></div></>}
 </dialog>
}
