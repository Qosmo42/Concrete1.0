import fs from 'node:fs';
import { GEO } from '../js/sunstudy.js';
const D=Math.PI/180, KX=111319.5*Math.cos(GEO.lat*D), KY=111132.9, R=6371008.8;
const H=JSON.parse(fs.readFileSync('data/horizon.json'));
const peaks=[['Single Cone (Remarkables)',-45.07148,168.80776,2319],['Double Cone (Remarkables)',-45.06989,168.80559,2307],['Cecil Peak',-45.12161,168.63318,1978],['Walter Peak',-45.12826,168.56174,1800],['Bayonet Peaks',-45.15934,168.68814,null],['Deer Park Heights / Peninsula Hill',-45.04061,168.7234,834]];
console.log('GEO', GEO.lat.toFixed(6), GEO.lon.toFixed(6));
for (const [n,la,lo,e] of peaks){const x=(lo-GEO.lon)*KX,y=(la-GEO.lat)*KY,d=Math.hypot(x,y),b=(Math.atan2(x,y)/D+360)%360; const hz=H.altitude[Math.round(b/0.5)%720]; const ang=e?Math.atan2(e-353.6-1.2-d*d*0.87/2/R,d)/D:null; console.log(n,'brg',b.toFixed(0),'dist km',(d/1000).toFixed(1),'elev ang',ang?.toFixed(1),'skyline',hz);}
const S=JSON.parse(fs.readFileSync('data/sunhours.json'));
const pick=['2027-03-20','2027-06-21','2027-09-23','2027-12-21'];
for (const dt of pick){const i=S.dates.indexOf(dt); console.log(dt,'terrain',S.sunUpTerrain[i],'flat',S.sunUpFlat[i]); console.log(S.spaces.map((s,k)=>`${s.name}: ${S.all[i][k][0]}/${S.all[i][k][1]} (own ${S.own[i][k][0]}/${S.own[i][k][1]})`).join(' | '));}
