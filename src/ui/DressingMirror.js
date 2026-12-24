import * as THREE from 'three';
import { mergeWithVertexColors } from '../player/ProceduralAssetUtils.js';

// 两个机位分别拍摄镜中人和木框，直接在游戏的 WebGL 上绘制。
export function createDressingMirror(renderer) {
  const room = new THREE.Scene();
  const reflection = new THREE.Scene();
  room.background = new THREE.Color(0xf0f4f8);
  reflection.background = new THREE.Color(0xe6eff4);
  const fixtures = [];
  function furnish(scene, build) {
    const parts = [];
    build((x,y,z,w,h,d,color) => parts.push({
      geo:new THREE.BoxGeometry(w,h,d), pos:[x,y,z], color, disposeSource:true,
    }));
    const fixture = new THREE.Mesh(mergeWithVertexColors(parts), new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}));
    fixtures.push(fixture);
    scene.add(fixture, new THREE.HemisphereLight(0xffffff,0xc8d4dc,1.62));
    const light = new THREE.DirectionalLight(0xfffaf2,1.82);
    light.position.set(-3,5,3);
    scene.add(light);
  }
  const x = -.69, y = 1.17, width = 1.22, height = 2.27;
  furnish(room, box => {
    box(0,2.1,-.46,14,4.2,.10,0xf4f6f9);
    box(0,.58,-.39,14,1.16,.06,0xb6dcd0);
    box(0,1.17,-.34,14,.055,.06,0x1f2630);
    box(0,-.05,0,15,.1,18,0xe3e8ee);
    for(let i=-6;i<6;i+=.28) box(i,.57,-.35,.014,1.12,.02,0x9ccab9);
    box(-2,1.37,-.30,.62,2.68,.09,0x649ec4);
    for(let i=-2.28;i< -1.72;i+=.105) box(i,1.38,-.23,.048,2.64,.11,0x528cb5);
    box(.99,.40,-.04,1.12,.07,.42,0xd6b084);
    for(const i of [.52,1.45]) box(i,.19,-.04,.05,.38,.35,0x27303c);
    box(x,y,-.22,width+.10,height+.10,.10,0x14181f);
    box(x,y,-.16,width+.03,height+.03,.035,0xccf73a);
  });
  furnish(reflection, box => {
    box(0,1.5,-1.5,6,3,.1,0xf2f6fa);
    box(0,.55,-1.42,6,1.1,.08,0xc3e4da);
    box(0,-.02,0,6,.04,10,0xe5eaef);
  });
  const target = new THREE.WebGLRenderTarget(384,704);
  target.texture.colorSpace = THREE.SRGBColorSpace;
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(width,height),new THREE.MeshBasicMaterial({map:target.texture,toneMapped:false}));
  glass.position.set(x,y,-.137);
  room.add(glass);
  const portraitCamera = new THREE.PerspectiveCamera(32,width/height,.02,25);
  const camera = new THREE.PerspectiveCamera(39,1,.02,35);
  const holder = new THREE.Group();
  reflection.add(holder);
  let cachedW = renderer.domElement.clientWidth || window.innerWidth || 1280;
  let cachedH = renderer.domElement.clientHeight || window.innerHeight || 720;
  const syncDomSize = () => {
    const w = renderer.domElement.clientWidth;
    const h = renderer.domElement.clientHeight;
    if (w > 0) cachedW = w;
    if (h > 0) cachedH = h;
  };
  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined' && renderer.domElement) {
    resizeObserver = new ResizeObserver((entries) => {
      for (let i = 0; i < entries.length; i++) {
        const cr = entries[i].contentRect;
        if (cr && cr.width > 0 && cr.height > 0) {
          cachedW = cr.width;
          cachedH = cr.height;
        }
      }
    });
    resizeObserver.observe(renderer.domElement);
  }
  window.addEventListener('resize', syncDomSize);

  function render(closeup, bounds) {
    const w = cachedW;
    const h = cachedH;
    if (!w || !h || !bounds || !bounds.height || !bounds.width) return;
    portraitCamera.position.set(0,closeup ? 1.49 : 0.90,closeup ? 1.26 : 3.29);
    portraitCamera.lookAt(0,closeup ? 1.46 : 0.86,0);
    // 让镜子占满可操作区，竖屏时登记纸移到镜子下方。
    const span = Math.max(height*h/(bounds.height*.88),width*h/(bounds.width*.85));
    const cx = x + (.5-(bounds.x+bounds.width/2)/w)*span*w/h;
    const cy = y + ((bounds.y+bounds.height/2)/h-.5)*span;
    camera.position.set(cx,cy,span/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)))-.137);
    camera.rotation.set(0,0,0);
    camera.aspect=w/h;
    camera.updateProjectionMatrix();
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(target);
      renderer.render(reflection,portraitCamera);
      renderer.setRenderTarget(null);
      renderer.render(room,camera);
    } finally {
      renderer.setRenderTarget(previous);
    }
  }
  function dispose() {
    window.removeEventListener('resize', syncDomSize);
    try {
      resizeObserver?.disconnect();
    } catch {
      // ignore
    }
    resizeObserver = null;
    for(const object of [...fixtures,glass]) {
      object.geometry.dispose();
      object.material.dispose();
    }
    target.dispose();
  }
  return {holder,render,dispose};
}
