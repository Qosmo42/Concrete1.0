import React,{useState} from 'react';
import {localDay} from './useJournal';

const storageKey='little-pause-private-v1';
const encoder=new TextEncoder();
const random=n=>crypto.getRandomValues(new Uint8Array(n));
async function derive(password,salt){
 const base=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},base,
  {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function persist({key,salt,entries,raw}){
 const iv=random(12);
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encoder.encode(JSON.stringify(entries)));
 const next=JSON.stringify({salt:[...salt],iv:[...iv],data:Array.from(new Uint8Array(encrypted))});
 if(localStorage.getItem(storageKey)!==raw)throw Error('Diary changed');
 localStorage.setItem(storageKey,next);
 return next;
}

export default function Diary({dirtyRef}){
 const [vault,setVault]=useState(null);
 const [exists,setExists]=useState(()=>{try{return localStorage.getItem(storageKey)!==null;}catch{return true;}});
 const [day,setDay]=useState(localDay);
 const [text,setText]=useState('');
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);

 const dirty=vault&&text!==(vault.entries[day]||'');
 React.useEffect(()=>{
  dirtyRef.current=!!dirty;
  function warn(event){event.preventDefault();event.returnValue=true;}
  if(dirty)window.addEventListener('beforeunload',warn);
  return ()=>window.removeEventListener('beforeunload',warn);
 },[dirty,dirtyRef]);
 function changeDay(value){
  if(!value || (dirty&&!window.confirm('Discard your unsaved changes?')))return;
  setDay(value);setText(vault.entries[value]||'');setMessage('');
 }
 async function unlock(e){
  e.preventDefault();
  const form=new FormData(e.currentTarget);
  const password=form.get('password');
  if(!exists&&password!==form.get('confirm'))return setMessage('The passwords don’t match.');
  setBusy(true);
  try{
   const raw=localStorage.getItem(storageKey);
   if(exists!==(raw!==null)){setExists(!exists);setMessage('Diary changed. Please try again.');return;}
   const stored=JSON.parse(raw);
   const salt=exists?new Uint8Array(stored.salt):random(16);
   const key=await derive(password,salt);
   const entries=exists?JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt(
    {name:'AES-GCM',iv:new Uint8Array(stored.iv)},key,new Uint8Array(stored.data)))):{};
   const opened={key,salt,entries,raw};
   if(!exists)opened.raw=await persist(opened);
   setVault(opened);setText(entries[day]||'');setMessage('');
  }catch{setMessage(exists?'Could not unlock. Check your password and browser storage.':'Could not create your diary. Check browser storage and use localhost or HTTPS.');}
  finally{setBusy(false);}
 }
 async function save(){
  setBusy(true);
  try{
   const next={...vault,entries:{...vault.entries,[day]:text}};
   next.raw=await persist(next);
   setVault(next);setMessage('Page encrypted and saved in this browser.');
  }catch{setMessage('Save failed. Check storage or changes in another tab. Your draft is still here.');}
  finally{setBusy(false);}
 }
 return <section className="diary">
 <h2>Secret diary</h2>
 {!vault?<form onSubmit={unlock}>
 <p className="intro">These pages are encrypted in this browser and kept out of My book. Clearing site data deletes them. There’s no password recovery.</p>
 <label>{exists?'Password':'Choose a password (at least 10 characters)'}<input type="password" name="password" required minLength={10} autoComplete={exists?'current-password':'new-password'}/></label>
 {!exists&&<label>Confirm password<input type="password" name="confirm" required autoComplete="new-password"/></label>}
 <button disabled={busy} className="primary">{busy?'Please wait…':exists?'Unlock diary':'Create secret diary'}</button>
 </form>:<>
 <div className="tools"><input type="date" aria-label="Diary date" value={day} disabled={busy} onChange={e=>changeDay(e.target.value)}/>
 <select aria-label="Saved diary pages" value={vault.entries[day]?day:''} disabled={busy} onChange={e=>changeDay(e.target.value)}>
 <option value="" disabled>Saved pages</option>{Object.keys(vault.entries).sort().reverse().map(d=><option key={d}>{d}</option>)}</select>
 <button disabled={busy} onClick={()=>{if(!dirty||window.confirm('Discard unsaved changes and lock?')){setVault(null);setExists(true);setText('');setMessage('Diary locked.');}}}>Lock diary</button></div>
 <textarea aria-label="Secret diary entry" autoComplete="off" spellCheck={false} rows={10} value={text} disabled={busy} placeholder="Dear diary…" onChange={e=>{setText(e.target.value);setMessage('');}}/>
 <div className="paper-footer"><span>{dirty?'Unsaved changes. ':''}Save before leaving this tab. Leaving locks your diary.</span>
 <button className="primary" onClick={save} disabled={!dirty||busy||!text.trim()}>Save page</button></div>
 </>}
 <p role="status">{message}</p></section>
}
