// Draw natively shared glTF prototypes with instancing and a coarser index range in the distance.
function createForest(T,parent,renderer){
 const batches=new Map();
 for(const obj of [...parent.children]){
  let k=obj.userData.treeType;
  if(k==null||!obj.isMesh)continue;
  if(!batches.has(k))batches.set(k,{geom:obj.geometry,material:obj.material,short:obj.userData.farCount,positions:[]});
  const batch=batches.get(k);
  obj.updateMatrix();batch.positions.push([obj.position,obj.matrix]);
  parent.remove(obj);
 }
 for(const b of batches.values()){
  const material=b.material= b.material.clone();
  material.alphaToCoverage=false;
  material.alphaTest=.304;
  // Use radial crown normals on the backs of leaf sprays too.
  material.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',T.ShaderChunk.normal_fragment_begin.replace(/normal \*= faceDirection;/g,''));
  };
  material.customProgramCacheKey=()=>'canopy-normal';
  material.map.anisotropy=Math.min(2,renderer.capabilities.getMaxAnisotropy());
  const lowGeom=new T.BufferGeometry();
  lowGeom.index=b.geom.index;lowGeom.attributes=b.geom.attributes;lowGeom.setDrawRange(0,b.short);
  for(const part of ['close','far']){
   const mesh=new T.InstancedMesh(part==='close'?b.geom:lowGeom,material,b.positions.length);
   mesh.name=part==='close'?'近景枝叶':'远景树冠';mesh.count=0;mesh.frustumCulled=false;
   mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
   mesh.castShadow=true;mesh.receiveShadow=true;
   b[part]=mesh;parent.add(mesh);
  }
 }
 let last=new T.Vector3(1e7,1e6,1e7),res='';
 return function updateForest(cam,q){
  if(last.distanceToSquared(cam.position)<100&&q===res)return;
  last.copy(cam.position);res=q;let n=0;
  const bound=(q==='low'?64:159)**2;
  for(const b of batches.values()){
   b.close.count=0;b.far.count=0;
   for(const [p,m] of b.positions){
    let set=(p.distanceToSquared(cam.position)<bound)?b.close:b.far;
    set.setMatrixAt(set.count++,m);
   }
   b.close.instanceMatrix.needsUpdate=true;b.far.instanceMatrix.needsUpdate=true;
   b.close.visible=b.close.count>0;b.far.visible=b.far.count>0;
   n+=b.close.count;
  }
  return n;
 };
}
