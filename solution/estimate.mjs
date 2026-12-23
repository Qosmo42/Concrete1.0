/**
 * Concord4. All inputs are per-chart gameplay events at the original speed.
 * Parameters come from the published estimator ranges and scale tables.
 */
import {readFileSync} from 'node:fs';
import {runXdc1EstimatorFromText as xdc1} from '../sources/osumania_map_analyser/ManiaMapAnalyser by Leo_Black/js/estimator/xdc1Estimator.js';
import {fileURLToPath} from 'node:url';
import {predictDetails} from '../sources/Koishi/koishi.mjs';
import {analyze as mixed} from './mixed.mjs';
import {canonical,structure} from './physical.mjs';
import {normalizeStar} from './normalize.mjs';
import {releaseEstimate} from './release.mjs';
import {courseAdjustment} from './course.mjs';
import {runSunnyEstimatorFromText as sunny} from '../sources/osumania_map_analyser/ManiaMapAnalyser by Leo_Black/js/estimator/sunnyEstimator.js';
import {rcExt4K} from '../sources/osumania_map_analyser/ManiaMapAnalyser by Leo_Black/js/estimator/intervals/4k-rc-ext.js';
import {ln4K} from '../sources/osumania_map_analyser/ManiaMapAnalyser by Leo_Black/js/estimator/intervals/4k-ln.js';

const finite = Number.isFinite;
const clamp = (x,a,b) => Math.min(b,Math.max(a,x));
const ramp = (x,a,b) => clamp((x-a)/(b-a),0,1);
const mix = (a,b,p) => a+(b-a)*p;

export function parseEvents(raw) {
  let section = '', mode, keys;
  const notes = [];
  for (const line of raw.split(/\r\n?|\n/)) {
    const s = line.trim();
    if (!s || s.startsWith('//')) continue;
    if (s.startsWith('[') && s.endsWith(']')) {section = s; continue;}
    if (section === '[General]' && s.startsWith('Mode:')) mode = Number(s.slice(5));
    if (section === '[Difficulty]' && s.startsWith('CircleSize:')) keys = Number(s.slice(11));
    if (section !== '[HitObjects]') continue;
    const a = s.split(',');
    const x = Number(a[0]), start = Math.trunc(Number(a[2])), type = Number(a[3]);
    const end = type & 128 ? Math.trunc(Number(a[5]?.split(':')[0])) : start;
    if (!finite(x) || !finite(start) || !finite(end) || !(type & 129) || end<start)
      throw Error('Invalid note');
    notes.push([start,clamp(Math.floor(x/128),0,3),end]);
  }
  if (mode!==3 || keys!==4) throw Object.assign(Error('Only native mania 4K is supported'),{code:'SCOPE'});
  if (notes.length<2) throw Error('Too few notes');
  notes.sort((a,b)=>a[0]-b[0] || a[1]-b[1] || a[2]-b[2]);
  return notes;
}

function curve(table, start) {
  return table.map(([lo,hi],i)=>[(lo+hi)/2,start+i*0.2]);
}
const rc = curve(rcExt4K,-2.4);
const ln = curve(ln4K,5);
// Extend the native LN scale through the lower four grades using the
// spacings of the published RC ruler, anchored continuously to LN 5.
const sr5 = rc[37][0];
const low = rc.filter(([,d])=>d>=1 && d<5-1e-6).map(([s,d])=>[s+ln[0][0]-sr5,d]);
const lnRuler = low.concat(ln);
export function interpolate(knots, star) {
  if (!finite(star)) throw Error('Non-finite strain');
  let j = 1;
  while (j<knots.length-1 && knots[j][0]<star) j++;
  const [x0,y0] = knots[j-1], [x1,y1] = knots[j];
  return mix(y0,y1,(star-x0)/(x1-x0));
}

export async function features(notes,{withKoishi=true}={}) {
  const f=structure(notes);
  const kind=f.ratio>0.18?'ln':'rc';
  const text=canonical(notes,kind==='ln'?8.5:9);
  const observed=sunny(text,{speedRate:1}).star;
  if(!(observed>0)) throw Error('No positive physical estimate');
  const normalized=normalizeStar({...f,observed},kind);
  const common={...f,kind,observed,normalized};
  if(kind==='ln') {
    const lnSunny=clamp(interpolate(lnRuler,observed),1,20);
    const lnNorm=clamp(interpolate(lnRuler,normalized),1,20);
    const x=xdc1(text,{speedRate:1}).numericDifficulty;
    // Project the hand model's RC-scale rating onto the LN scale at equal
    // reference star demand. The two published scales diverge near the top.
    const equiv=finite(x)?interpolate(rc.map(([s,d])=>[d,s]),x):null;
    const projected=finite(equiv)?clamp(interpolate(lnRuler,equiv),1,20):null;
    return {...common,lnSunny,lnNorm,x,projected,...releaseEstimate(notes,f)};
  }
  // Approximate a typical timing window using demand alone. Never read
  // file OD: some packs assign it using the human grade.
  const neutral=clamp(interpolate(rc,observed),-2.5,27);
  const od=7+2*ramp(neutral,0,11);
  const m=await mixed(od===9?text:canonical(notes,od));
  let k=null;
  try {if(withKoishi) k=predictDetails(text);}
  catch(e) {
    if(!/^(BelowScope|AboveScope|TooShort|UnsupportedLN):/.test(e.message)) throw e;
  }
  const rcSunny=clamp(interpolate(rc,observed),-2.5,27);
  const rcNorm=clamp(interpolate(rc,normalized),-2.5,27);
  return {...common,rcSunny,rcNorm,m:m.dan,source:m.source,c:m.comp,
    k:k?.constant ?? null,tree:k?.tree??null,svr:k?.kernel??null};
}
// Base score used for independent synthetic course calibration. No Koishi.
export function anchor(f) {
  if(f.kind==='rc') return f.m;
  // The release regression was designed on LN courses averaging more than
  // 60% holds. Back off for tap-heavy hybrids and outside its 16-grade range.
  const weight=0.5*ramp(f.ratio,0.18,0.60)*(1-ramp(f.lnSunny,15,17));
  const center=mix(f.lnSunny,f.releaseDan,weight);
  const handWeight=finite(f.projected)?ramp(f.x,10.5,11.5)/3:0;
  return handWeight>0 ? mix(center,f.projected,handWeight) : center;
}
export function koishiWeight(f) {
  if(!finite(f.k)) return 0;
  const support=Math.min(ramp(f.k,11,11.5),ramp(f.k,17,16.5));
  const consistency=1/(1+Math.max(0,Math.abs(f.tree-f.svr)-0.5)**2);
  return 2/3*support*consistency;
}
export function combine(f,adjustment=0,withKoishi=true) {
  const base=anchor(f)+adjustment;
  const w=withKoishi?koishiWeight(f):0;
  return w>0 ? mix(base,f.k,w) : base;
}
export function score(f) {
  const unfused=anchor(f);
  const adjustment=courseAdjustment(f,unfused);
  const dan=combine(f,adjustment);
  if(!finite(dan)) throw Error('No valid estimate');
  return {...f,dan,unfused,noKoishi:combine(f,adjustment,false),
    noCourse:combine(f),adjustment};
}
export async function analyze(raw) {
  return score(await features(parseEvents(raw)));
}
if (process.argv[1]===fileURLToPath(import.meta.url)) {
  if (process.argv.length!==3) throw Error('Usage: node estimate.mjs path/to/chart.osu');
  console.log((await analyze(readFileSync(process.argv[2],'utf8'))).dan.toFixed(4));
}
