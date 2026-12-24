import { LD_X, LD_Z, EXPO_X, EXPO_Z, plazaY } from './LiudongPlan.js';
import { paving } from '../../urban/StreetPaving.js';

// 弧带石材、图书馆轴线和步行道均由同一片铺地绘制。以本地米数取样，远景不靠堆砌地砖。
const granite = /* glsl */ `
  vec2 court=pos-vec2(-51.,154.);
  float d=length(court);
  float u=abs(court.x);
  vec3 graphite=vec3(.121,.16,.193);
  vec3 pale=vec3(.67,.65,.583);
  stone = vec3(.465,.50,.52);
  float center=1.-smoothstep(74.,93.,u);
  vec2 large=pos/1.35;
  vec2 alt=.5-.5*cos(3.14159265*large);
  vec2 mask=smoothstep(vec2(.22),vec2(.31),alt);
  float tile=mix(mix(mask.x,1.-mask.x,mask.y),.5,smoothstep(.26,.78,length(fwidth(large))));
  float inner=center*smoothstep(94.,108.,d)*(1.-smoothstep(151.,154.,d));
  stone=mix(stone,mix(pale,vec3(.291,.31,.321),tile),inner);
  float hand=mod(d-108.,31.);
  float ramp=band(d,110.,2.)+band(d,141.,2.);
  float stripe=band(fract(hand*1.5),.49,.13);
  stone=mix(stone,mix(graphite,vec3(.32,.37,.396),stripe),ramp*center);
  float circles=band(d,53.,.16)+band(d,62.,.412)+band(d,75.,.1)+band(d,94.,.29)+band(d,96.,.058);
  stone=mix(stone,graphite,min(circles,1.)*center);
  float entry=band(u,0.,4.9);
  stone=mix(stone,pale,entry*.38);
  stone=mix(stone,graphite,band(u,5.1,.107));
  float avenue=abs(pos.x-118.);
  if(pos.x>56.&&pos.y<91.){
    stone=mix(stone,pale,band(avenue,0.,10.));
    stone=mix(stone,graphite,band(avenue,7.,.6)+band(avenue,4.,.19)+band(avenue,10.,.56));
    stone=mix(stone,vec3(.39,.21,.128),band(avenue,23.,2.47));
  }
  if(pos.x>97.&&pos.x<137.&&pos.y< -14.55&&pos.y> -63.){
    stone=mix(vec3(.454,.293,.145),vec3(.174,.091,.039),.43*band(fract(pos.x*3.46),.5,.061));
  }
  float keyDisc=length(pos-vec2(-51.,65.));
  stone=mix(stone,graphite,.67*band(keyDisc,11.1,.19)+.86*band(keyDisc,11.8,.068));
`;

// 在台地半径变化处落顶点，比在 8 万平方米上均匀细分的面数少一个数量级。
export function expoPaving({ lib, group }) {
  const cuts = [-195, -145, -94];
  for (let i = -93; i <= 93; i++) cuts.push(i);
  cuts.push(94, 156, 246);
  const rows = 11;
  const arc = (a, r) => EXPO_Z - Math.sqrt(r * r - a * a);
  const zAt = (a, k) => {
    const r = Math.min(94, Math.abs(a));
    if (!k) return -130;
    if (k === 1) return -10;
    if (k <= 5) return arc(r, 143 - ((k - 2) * 4) / 3);
    if (k <= 9) return arc(r, 112 - ((k - 6) * 4) / 3);
    if (k === 10) return 108;
    return 130;
  };
  paving({ lib }, group, 'LiudongCourtStone', [0, 0, cuts.length - 1, rows], granite, {
    step: 1,
    bias: 0,
    sealEdges: false,
    transform: (i, j) => [LD_X + EXPO_X + cuts[i], LD_Z + zAt(cuts[i], j)],
    uvAt: (x, z) => [x - LD_X, z - LD_Z],
    level: (x, z) => plazaY(x - LD_X, z - LD_Z),
  });
}
