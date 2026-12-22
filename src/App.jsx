import React, { useState } from 'react';
import { Letter, ThemePicker, useClock } from './Comfort';
import useJournal from './useJournal';
import ScribblePad from './ScribblePad';
import BreathingDialog from './BreathingDialog';
import DailyNote from './DailyNote';
import Journalling from './Journalling';

import MemoryBook, { BookIcon } from './MemoryBook';
import Mochi, { CatToggle } from './Mochi';
import Diary from './Diary';


const spaces = [
 ['gratitude', 'Little gratitudes', 'M12 21 3.7 12.6C-1 7.5 5 0 10 5l2 2 2-2c5-5 11 2.5 6.3 7.6Z'],
 ['thoughts', 'My day & thoughts', 'M8 18H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-6l-5 4ZM7 9h10M7 13h6'],
 ['scribble', 'Scribble & unwind', 'M3 21l1-5L17 3q1-1 2 0l2 2q1 1 0 2L8 20ZM14 6l4 4M4 16l4 4'],
 ['journalling', 'Journalling', 'M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6ZM3 7h5M3 12h5M3 17h5M11 8h5M11 12h4'],
 ['diary', 'Secret diary', 'M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM7 10V7a5 5 0 0 1 10 0v3M12 14v3']
];

const mobileView = typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)');
function subscribeView(refresh) {
 mobileView.addEventListener('change', refresh);
 return () => mobileView.removeEventListener('change', refresh);
}

export default function App() {
 const mobile = React.useSyncExternalStore(subscribeView, () => mobileView.matches, () => false);
 const now = useClock();
 const [collapsed, setCollapsed] = useState(false);
 const [cat,setCat]=useState(()=>{
  try{return localStorage.getItem('little-pause-mochi')!=='hidden';}catch{return true;}
 });
 function toggleCat(){
  setCat(!cat);
  try{localStorage.setItem('little-pause-mochi',cat?'hidden':'visible');}catch{/* Session only. */}
 }
 const [tab, setTab] = useState('gratitude');
 const [breathing, setBreathing] = useState(false);
 const [book,setBook] = useState(false);
 const [flip,setFlip] = useState(false);
 const dirtyDiary = React.useRef(false);
 function switchTab(next){
  setFlip(false);
  if(tab==='diary' && next!=='diary' && dirtyDiary.current && !window.confirm('Discard unsaved changes and lock the diary?'))return;
  setTab(next);
  if(mobile)
   document.querySelector('.paper').scrollIntoView({block:'start'});
 }
 const special = tab === 'journalling' || tab === 'diary';
 const journal = useJournal();
 const controls = <div className="comfort">
 <ThemePicker now={now}/>
 <CatToggle visible={cat} onClick={toggleCat}/>
 <button id="breathe" aria-label="Take a breath" title="Take a breath" onClick={() => setBreathing(true)}>
  <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
   <path d="M3 8h9a3 3 0 1 0-3-3M3 12h16a3 3 0 1 0-3-3M5 16h9a3 3 0 1 1-3 3"/>
  </svg>
  <span>Take a breath</span>
 </button>
</div>;
 return <>
<div className={collapsed ? 'workspace collapsed' : 'workspace'}>
{cat && <Mochi/>}
<aside className="sidebar">
 <div className="sidebar-top">
  <span>little pause.</span>
  <button aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed}
    aria-controls="spaces" onClick={() => setCollapsed(!collapsed)}>
   <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
    <rect x="2" y="4" width="20" height="16" rx="3"/><path d="M9 4v16"/>
   </svg>
  </button>
 </div>
 <nav id="spaces" className="spaces" aria-label="Your spaces">
 {spaces.map(([key, label, path]) =>
  <button key={key} data-tab={key} aria-pressed={tab === key} aria-label={label} title={label} onClick={() => switchTab(key)}>
   <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>
   <span>{label}</span>
  </button>
 )}
 <button aria-label="My book" title="My book" aria-haspopup="dialog" onClick={()=>setBook(true)}><BookIcon/><span>My book</span></button>
</nav>
{!mobile && controls}
</aside>
<main><section className="welcome"><div><div className="date-row"><p id="today">{now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>{cat && <Letter now={now}/>}</div><h1>Come in. Set it all down.</h1><p>No perfect words. No pressure to feel a certain way.<br />Just a little space, all yours.</p>
{mobile && controls}</div><DailyNote /></section>
<div className="layout">

<div className={flip?"paper turn":"paper"} onAnimationEnd={e=>{if(e.animationName==="leaf")setFlip(false);}}><div className="paper-top" hidden={special}><span>A MOMENT FOR YOU</span><label>Your day <input type="date" id="date" value={journal.date} onChange={e => journal.changeDate(e.target.value)} /></label></div>
<section id="gratitude" hidden={tab !== "gratitude"}><h2>What made today a little softer?</h2><p className="intro">A kind word. Warm sunlight. Making it through.<br />Small things count, too.</p><label className="prompt"><em>01</em><span>Something that made me smile<textarea data-field="smile" value={journal.entry.smile || ""} onChange={e => journal.update("smile", e.target.value)} rows="2" placeholder="Maybe it was the first sip of your morning tea…"></textarea></span></label><label className="prompt"><em>02</em><span>Someone or something I’m grateful for<textarea data-field="grateful" value={journal.entry.grateful || ""} onChange={e => journal.update("grateful", e.target.value)} rows="2" placeholder="A person, a place, a tiny everyday thing…"></textarea></span></label><label className="prompt"><em>03</em><span>Something I appreciate about myself<textarea data-field="self" value={journal.entry.self || ""} onChange={e => journal.update("self", e.target.value)} rows="2" placeholder="Give yourself a little credit…"></textarea></span></label></section>
<section id="thoughts" hidden={tab !== "thoughts"}><h2>How was your day, really?</h2><p className="intro">The lovely bits, the messy bits, the things still on your mind.</p><label htmlFor="journal">Today’s thoughts</label><textarea id="journal" data-field="journal" value={journal.entry.journal || ""} onChange={e => journal.update("journal", e.target.value)} rows="13" placeholder="Start anywhere. Nobody’s grading this."></textarea></section>
{tab==='diary' && <Diary dirtyRef={dirtyDiary}/>}
<ScribblePad active={tab === "scribble"} /><Journalling active={tab === "journalling"} />
<div className="paper-footer" hidden={special}><span id="status" role="status">{journal.status}</span><button id="save" className="primary" hidden={tab === "scribble"} onClick={() => { if(journal.save(tab) && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) setFlip(true); }}>Keep this moment</button></div></div>
</div><footer><span>One small pause can be enough.</span><span>Made for your very human days.</span></footer></main>
</div>

{book && <MemoryBook deletePage={journal.deletePage} date={journal.date} close={()=>setBook(false)}/>}
{breathing && <BreathingDialog onClose={() => setBreathing(false)} />}
</>;
}
