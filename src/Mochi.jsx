import React, {useEffect, useState} from 'react';
import './mochi.css';

const stops = [
  ['play', .36, 5200], ['eat', .91, 6400], ['sleep', .69, 15500],
  ['play', .09, 5300], ['sleep', .28, 12000], ['eat', .76, 6200]
];

function Face({resting}) {
  return <g>
    <path fill="#ffdfb7" d="M-21-4 L-22-21 Q-22-24-19-22 L-7-15 Q1-17 8-15 L19-23 Q22-25 22-21 L21-4 C30 20-27 20-21-4Z"/>
    <path fill="#e69869" stroke="none" d="M-20-20L-10-14Q-16-11-20-6ZM20-20L11-14Q17-11 20-6ZM-6-14Q-4-2-2-15M1-15Q4-3 6-14"/>
    <ellipse cy="6" rx="13" ry="6.5" fill="#fff6e4" stroke="none"/>
    {resting ? <path d="M-13 0q4 5 8 0M5 0q4 5 8 0"/> :
      <g className="mochi-eyes" fill="#60453e"><ellipse cx="-9" rx="1.3" ry="2"/><ellipse cx="9" rx="1.3" ry="2"/></g>}
    <path d="M-3 5q2 2 3-1q2 3 4 1M-15 4l-9-1M-15 7l-8 2M15 4l9-1M15 7l8 2" strokeWidth="1.2"/>
    <path fill="#ae6560" stroke="none" d="M-3 2Q0 1 3 2L0 5Z"/>
    <path d="M-14 5h3M11 5h3" stroke="#eea08b" strokeWidth="3"/>
  </g>;
}

function Sleeping(){
 return <>
  <g className="mochi-breathe">
   <path fill="#edaa73" d="M24 79C12 37 77 28 92 63Q104 89 57 88Q30 88 24 79Z"/>
   <path d="M39 49l5 9M48 45l4 9M59 44l2 7" stroke="#c67b50" strokeWidth="4"/>
  </g>
  <g transform="translate(77 73) rotate(8)"><Face resting/></g>
  <path d="M23 67Q16 90 74 84" strokeWidth="13"/>
  <path d="M23 67Q16 90 74 84" stroke="#efad76" strokeWidth="9"/>
  <path d="M65 84h9" stroke="#fff2d9" strokeWidth="9"/>
  <path className="mochi-dream" d="M89 41h7l-7 7h7M100 26h10l-10 10h10" stroke="#98718a"/>
 </>;
}

function Awake({action}){
 const playing=action==='play', eating=action==='eat';
 return <>
  {playing && <g className="mochi-ball">
    <circle cx="112" cy="78" r="10" fill="#e99db1"/>
    <path d="M104 73q10 1 14 12M103 78q7 0 11 9M108 69q10 2 13 10" stroke="#ae6078" strokeWidth="1.3"/>
  </g>}
  <g className="mochi-body">
   <g className="mochi-tail">
    <path d="M37 63C7 61 28 23 10 27" strokeWidth="13"/>
    <path d="M37 63C7 61 28 23 10 27" stroke="#eba46e" strokeWidth="9"/>
    <path d="M16 30Q14 26 10 27" stroke="#fff1d7" strokeWidth="9"/>
   </g>
   {[39,71,32,64].map((x,i)=><g key={x} transform={'translate('+x+' 69)'}>
    <path className={'mochi-leg leg-'+i} d="M-5-3L-5 14Q-5 20 7 18Q12 17 5 11L6-3Z" fill={i<2?'#d69668':'#ffe1bb'}/>
   </g>)}
   <path fill="#f4b780" d="M26 69C19 38 66 42 80 51Q91 63 72 73Q49 80 26 69Z"/>
   <path d="M39 49l3 9M49 48l2 8M59 49l1 6" stroke="#cd7c50" strokeWidth="4"/>
   <path d="M31 68Q51 80 73 68" stroke="#ffe1bb" strokeWidth="6"/>
   <g className="mochi-head"><g transform="translate(80 49)"><Face resting={eating}/></g></g>
  </g>
  {eating && <g>
   <path fill="#b17446" d="M74 76Q76 69 82 72Q86 66 91 71Q98 69 101 76Z"/>
   <path fill="#99c6bf" d="M69 75h36l-4 10q-1 3-5 3H78q-4 0-5-3Z"/>
   <path d="M74 79h26" stroke="#d9efe5"/>
  </g>}
 </>;
}

export function CatToggle({visible,onClick}){
 const label=visible?'Hide Mochi':'Show Mochi';
 return <button className="cat-toggle" aria-label={label} title={label} aria-pressed={visible} onClick={onClick}>
  <svg viewBox="0 0 24 24" width="21" height="21" fill="currentColor" aria-hidden="true">
   <ellipse cx="4" cy="10" rx="2" ry="3"/><ellipse cx="9" cy="6" rx="2.2" ry="3"/>
   <ellipse cx="15" cy="6" rx="2.2" ry="3"/><ellipse cx="20" cy="10" rx="2" ry="3"/>
   <path d="M5 18Q5 15 10 11Q12 9 14 11Q19 15 19 18Q19 22 14 20Q12 19 10 20Q5 22 5 18"/>
  </svg></button>;
}

export default function Mochi(){
 const [pose,setPose]=useState({action:'sleep',x:.08,left:false,ms:0});
 useEffect(()=>{
  const motion=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let timer;
  function start(){
   clearTimeout(timer);
   let x=.08, i=0;
   setPose({action:'sleep',x,left:false,ms:0});
   if(motion?.matches)return;
   function walk(){
    const [action,target,pause]=stops[i++ % stops.length];
    const ms=Math.max(2300,Math.abs(target-x)*window.innerWidth*12);
    const left=target<x;
    x=target;
    setPose({action:'walk',x,left,ms});
    timer=setTimeout(()=>{
     setPose({action,x,left,ms:0});
     timer=setTimeout(walk,pause);
    },ms);
   }
   timer=setTimeout(walk,1200);
  }
  start();
  motion?.addEventListener('change',start);
  return ()=>{clearTimeout(timer);motion?.removeEventListener('change',start);};
 },[]);
 return <div className="mochi-track" aria-hidden="true">
  <div className={'mochi '+pose.action} style={{left:pose.x*100+'%',transitionDuration:pose.ms+'ms'}}>
   <svg viewBox="0 0 140 96" fill="none" stroke="#765446" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{transform:pose.left?'scaleX(-1)':undefined}}>
    <ellipse cx="60" cy="88" rx="47" ry="5" fill="#76544622" stroke="none"/>
    {pose.action==='sleep'?<Sleeping/>:<Awake action={pose.action}/>}
   </svg>
  </div>
 </div>;
}
