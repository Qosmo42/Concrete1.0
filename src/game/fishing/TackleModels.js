import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { getOrCreateCached, markShared, mergeWithVertexColors } from '../../player/ProceduralAssetUtils.js';
import { getAnimeToonGradient } from '../../engine/ClayToonMaterials.js';

const cache = new Map();
const ink = 0x192634, steel = 0x536475, gold = 0xffba42, pearl = 0xfff6d8;
const front = [Math.PI / 2, 0, 0];

function equipmentGeometry(item) {
  const parts = [];
  const part = (geo, x, y, z, color, rot, scale) =>
    parts.push({geo, pos:[x,y,z], color, rot, scale, disposeSource:true});
  const box = (w,h,d,r,...args) => part(new RoundedBoxGeometry(w,h,d,1,r), ...args);
  const disk = (r,h,...args) => part(new THREE.CylinderGeometry(r,r,h,28), ...args);
  const rim = (r,w,...args) => part(new THREE.TorusGeometry(r,w,6,28), ...args);
  const dot = (r,...args) => part(new THREE.SphereGeometry(r,10,8), ...args);

  if (item.id === 'sonar_portable') {
    // 掌上声呐，前面板与背侧锂电池、支架、天线均可绕看。
    const mint = 0x5af3ce;
    box(1.24,1.54,.52,.14, 0,.89,0, ink);
    box(1.08,1.35,.20,.1, 0,.91,.20, steel);
    box(.88,1.08,.24,.085, 0,.9,-.25, 0x303d4c);
    for (let i=0;i<4;i++) box(.54,.043,.026,.01, 0,1.10+i*.075,-.37, ink);
    for (const sign of [-1,1]) {
      box(.135,.85,.36,.055, sign*.609,.83,0, gold);
      for (let i=0;i<3;i++) box(.156,.044,.37,.02, sign*.606,.76+i*.103,0,ink);
      box(.20,.22,.59,.045, sign*.41,.14,-.03,ink);
    }
    disk(.464,.103, 0,1.1,.328,ink,front);
    disk(.401,.025, 0,1.1,.38,0x04595e,front);
    for (const r of [.177,.32,.409]) rim(r,.009,0,1.1,.398,mint);
    for (const spin of [0,Math.PI/2]) box(.758,.012,.013,.005,0,1.1,.399, 0x2bb59e,[0,0,spin]);
    box(.373,.022,.015,.005,.129,1.231,.415,mint,[0,0,.78]);
    for (const [x,y] of [[.18,.22],[-.15,.074],[.04,-.25]]) dot(.039,x,1.1+y,.42,gold);
    for (const i of [-1,0,1]) {
      disk(.1,.065,i*.29,.481,.321,ink,front);
      disk(.071,.072,i*.29, .481,.34,i ? pearl : mint,front);
    }
    disk(.093,.142,-.34,1.67,0,gold);
    disk(.064,.40,-.34,1.87,0,ink);
    dot(.063,-.34,2.065,0,mint);
    disk(.132,.138,.3,1.681,0,steel);
    disk(.136,.037,.3,1.747,0,gold);
  } else {
    const snail = item.id === 'bait_secret_snail', tide = item.id === 'bait_golden_tide';
    const accent = new THREE.Color(item.accentHex);
    // 罐体、包边、防滑旋盖、正面浮雕标识。背面接缝用三道水纹。
    disk(.588,.08, 0,.055,0,ink);
    disk(.617,1.05, 0,.605,0,pearl);
    disk(.624,.81, 0,.594,0,accent);
    for (const y of [.23,.96]) disk(.633,.032,0,y,0,gold);
    for (let i=0;i<3;i++) box(.39-.062*i,.044,.052,.019, 0,.511+.087*i,-.621,pearl);
    part(new THREE.CylinderGeometry(.502,.617,.147,28),0,1.199,0,pearl);
    disk(.513,.21,0,1.325,0,ink);
    disk(.622,.19,0,1.391,0,tide ? gold : ink);
    for (let i=0;i<22;i++) {
      const a=i*Math.PI/11;
      box(.055,.157,.04,.011, Math.sin(a)*.621,1.39,Math.cos(a)*.621, tide ? pearl : steel,[0,a,0]);
    }
    disk(.505,.032,0,1.49,0,accent);
    rim(.36,.023,0,1.514,0,pearl,front);
    disk(.322,.055,0,.602,.618,ink,front);
    rim(.308,.02,0,.602,.651,pearl);
    if (tide) {
      for (let i=0;i<8;i++) {
        const a=i*Math.PI/4;
        box(.045,.086,.039,.01,.19*Math.sin(a),.602+.19*Math.cos(a),.666,gold,[0,0,-a]);
      }
      dot(.113,0,.602,.669,gold);
      dot(.03,-.047,.652,.753,pearl);
    } else if (snail) {
      dot(.142,-.054,.61,.674,accent);
      rim(.085,.014,-.054,.61,.787,pearl);
      box(.36,.063,.062,.026,.018,.493,.674,pearl);
      dot(.069,.139,.572,.674,pearl);
      dot(.022,.157,.579,.74,ink);
      for (const i of [-1,1]) {
        box(.018,.09,.023,.008,.14+.032*i,.661,.672,gold,[0,0,-.34*i]);
        dot(.021,.14+.048*i,.712,.672,gold);
      }
    } else {
      for (let i=0;i<6;i++) {
        const a=.86+i*.72;
        dot(.084-i*.007,.148*Math.cos(a),.602+.148*Math.sin(a),.686,i%2?0xff8c5c:pearl);
      }
      dot(.024,.116,.731,.765,ink);
      for (const i of [-1,1]) box(.048,.108,.04,.02,-.013+i*.042,.454,.684,0xff8c5c,[0,0,-.87*i]);
    }
  }
  return markShared(mergeWithVertexColors(parts,{name:'Tackle_' + item.id}));
}

export function makeTackleModel(item, rodGeos, bobber) {
  const mat = getOrCreateCached(cache, 'toon', () =>
    markShared(new THREE.MeshToonMaterial({ vertexColors:true, gradientMap:getAnimeToonGradient('crisp3') })));
  const group = new THREE.Group();
  if (!rodGeos) {
    group.add(new THREE.Mesh(getOrCreateCached(cache,item.id,()=>equipmentGeometry(item)),mat));
    return group;
  }

  // 钓场手持的两段竿、浮漂共用原几何。仅将展示架上的径向比例放大，避免竿梢在小图中消失。
  const rig = new THREE.Group();
  const tip = new THREE.Mesh(rodGeos.tipGeo,mat);
  tip.position.set(0,.02,1.62);
  rig.add(new THREE.Mesh(rodGeos.lowerGeo,mat),tip);
  rig.rotation.set(0,Math.PI/2,.415,'ZXY');
  rig.scale.set(2.2,2.2,1);
  const top = rig.localToWorld(new THREE.Vector3(0,.02,2.9));
  const line = new THREE.Mesh(getOrCreateCached(cache,'line',()=>markShared(new THREE.CylinderGeometry(.006,.006,.36,6))),
    getOrCreateCached(cache,'lineMat',()=>markShared(new THREE.MeshBasicMaterial({color:steel}))));
  line.position.copy(top);
  line.position.y -= .18;
  const float = new THREE.Mesh(bobber,mat);
  float.position.copy(top);
  float.position.y -= .6;
  float.scale.setScalar(.56);
  group.add(rig,line,float);
  return group;
}

