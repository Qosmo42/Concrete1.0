import React, { useState } from 'react';
import { localDay } from './useJournal';
import { stickerStyle } from './stickerGeometry';
import StickerPage, { normalizeSticker } from './StickerPage';

const stickers = [
 ['cat','🐈','sleepy cat kitten pet'],['tea','🍵','tea matcha cozy drink'],['coffee','☕','coffee warm cozy drink'],['bear','🧸','teddy bear cute hug'],['moon','🌙','moon sleep night'],['stars','✨','stars sparkle magic'],['book','📚','books reading cozy'],['flower','🌷','flower tulip spring'],['plant','🪴','plant garden home'],['heart','💗','heart love pink'],['cloud','☁️','cloud sky soft'],['cake','🍰','cake sweet birthday'],['cookie','🍪','cookie baking cozy'],['yarn','🧶','yarn knitting craft'],['butterfly','🦋','butterfly blue nature'],['mushroom','🍄','mushroom forest cottage'],['rabbit','🐇','rabbit bunny cute'],['rainbow','🌈','rainbow happy color'],['candle','🕯️','candle warm cozy'],['letter','💌','letter love mail']
].map(([id,art,tags]) => ({id,art,tags}));
const key = 'little-pause-journalling';
export default function Journalling({ active }) {
 const [turn,setTurn]=useState(0);
 const [pages,setPages] = useState(() => {try { const data=JSON.parse(localStorage.getItem(key)||'[]'); return Array.isArray(data)?data.filter(p=>typeof p.id==='string' && typeof p.text==='string' && Array.isArray(p.stickers)):[]; }catch{return [];}});
 const [view,setView]=useState('write'); const [pendingDelete,setPendingDelete]=useState(null);
 const [title,setTitle]=useState(''); const [text,setText]=useState(''); const [selected,setSelected]=useState([]); const [message,setMessage]=useState(''); const [editing,setEditing]=useState(null);

 function save(e){e.preventDefault(); if(!text.trim()&&!selected.length){setMessage('Add a few words or a sticker first.');return;} const page={id:editing||crypto.randomUUID(),date:pages.find(p=>p.id===editing)?.date||localDay(),title:title.trim()||'A little memory',text,stickers:selected}; const next=editing?pages.map(p=>p.id===editing?page:p):[page,...pages]; try{localStorage.setItem(key,JSON.stringify(next));setPages(next);setEditing(null);setTitle('');setText('');setSelected([]);setTurn(t=>t+1);setView('saved');setMessage('Your page is saved on this device.');}catch{setMessage('Could not save. Your draft is still here. Please copy your words somewhere safe.');}}
 function deletePage(id){const next=pages.filter(p=>p.id!==id);try{localStorage.setItem(key,JSON.stringify(next));setPages(next);setPendingDelete(null);if(editing===id){setEditing(null);setTitle('');setText('');setSelected([]);}setMessage('Journal page deleted.');}catch{setMessage('Could not delete this page. Please try again.');}}
 return <section className="journalling" hidden={!active}>
 <div className="journal-heading"><div><h2>Your little journal.</h2><p className="intro">Words and keepsakes, collected your way.</p></div><div className="journal-views" aria-label="Journal views"><button type="button" aria-pressed={view==='write'} onClick={()=>setView('write')}>Write a page</button><button type="button" aria-pressed={view==='saved'} onClick={()=>setView('saved')}>Saved pages ({pages.length})</button></div></div>
 <p className="journal-status" role="status">{message}</p>
 <form className="journal-workspace" onSubmit={save} hidden={view!=='write'}>
 <StickerPage selected={selected} setSelected={setSelected} catalog={stickers} setMessage={setMessage}>
 <label htmlFor="page-title">Page title</label><input id="page-title" className="journal-title" value={title} onChange={e=>setTitle(e.target.value)} placeholder="Give today a name…" maxLength={120}/>
 <label htmlFor="page-words">Your words</label><textarea id="page-words" value={text} onChange={e=>setText(e.target.value)} rows={6} placeholder="What would you like to remember?"/>
 </StickerPage>
 <div className="journal-actions"><button className="primary" type="submit">{editing?'Save changes':'Save journal page'}</button>{editing&&<button type="button" onClick={()=>{setEditing(null);setTitle('');setText('');setSelected([]);}}>Cancel editing</button>}</div>
 </form>
 <div key={turn} className={turn?"saved-journals turn":"saved-journals"} onAnimationEnd={()=>setTurn(0)} hidden={view!=='saved'}>{pages.length>0 && <h3>Your journal pages <span>{pages.length}</span></h3>}{!pages.length?<div className="empty-pages"><h3>Start journalling to begin your collection.</h3><p>Write a few words or add a sticker. Your saved pages will appear here.</p><button className="primary" onClick={()=>{setView('write');setMessage('');}}>Write your first page</button></div>:pages.map(p=><article className="journal-memory" key={p.id}><div className="saved-sheet"><time>{p.date}</time><h4>{p.title}</h4><p>{p.text}</p><div className="sticker-layer">{p.stickers.map((raw,i)=>{const s=normalizeSticker(raw,i);return <span className="positioned-sticker" style={stickerStyle(s)} key={i} role="img" aria-label={s.id}>{s.src?<img src={s.src} alt=""/>:stickers.find(item=>item.id===s.id)?.art}</span>;})}</div></div><button type="button" onClick={()=>{setEditing(p.id);setTitle(p.title);setText(p.text);setSelected(p.stickers);setView('write');setMessage('Editing your saved page.');requestAnimationFrame(()=>document.getElementById('page-title')?.focus());}}>Edit page</button><button className="delete-page" type="button" onClick={()=>setPendingDelete(p.id)}>Delete page</button>{pendingDelete===p.id&&<div className="delete-confirm" role="group" aria-label="Confirm deletion"><p>Delete this page permanently?</p><button type="button" onClick={()=>deletePage(p.id)}>Yes, delete</button><button type="button" onClick={()=>setPendingDelete(null)}>Keep page</button></div>}</article>)}</div>
 </section>;
}
