import {T,PI,min,max,sin,cos,sqrt,mesh} from '../core.js';
import {sweep} from '../physics/shapes.js';

// Open end knots and the reflected circumferential basis match the
// Kirchhoff-Love surface in copper-mesh.h. Evaluate both tangents at the
// actual sample, including at both joins. Flat triangle normals tend to
// cause specular stepping on a tube before the mesh itself looks coarse.
function span(i,t,h,h0,h1){
  const k=h/(h+h0),l=h/(h+h1),a=k*(1-t)**2,c=l*t*t;
  const da=2*(t-1)*k,dc=2*t*l;
  return {i,a,b:1-a-c,c,da,db:-da-dc,dc};
}
export function tubeBasis({A,S,bias},across,around){
  const x=[],theta=[],w=[];
  for(let i=0;i<=S;i++){
    const t=PI*i/S;
    theta.push(t+bias*sin(2*t)*(.185-.155*cos(2*t)));
  }
  for(let a=0;a<=across;a++){
    const t=a*A/across,i=min(A-1,t|0);
    x.push(span(i,t-i,1,i?1:0,i===A-1?0:1));
  }
  for(let s=0;s<=around;s++){
    const side=s>around/2?-1:1;
    const a=min(s,around-s)*2*S/around,i=min(S-1,a|0),t=a-i;
    const h=theta[i+1]-theta[i],h0=!i?h:theta[i]-theta[i-1],h1=i===S-1?h:theta[i+2]-theta[i+1];
    const row=span(i,t,h,h0,h1),v=(theta[i]+t*h)/(2*PI);
    w.push({...row,side,r0:max(0,i-1)*8,r1:i*8,r2:min(S-1,i+1)*8,
      flip0:i?1:-1,flip2:i===S-1?-1:1,uv:side===1?v:1-v});
  }
  return {x,w};
}
function sheet(root,mat,n,m,b){
  const geo=sweep(n,m,b),attrs=geo.attributes,total=(n+1)*(m+1);
  for(const [key,k] of [['normal',3],['worked',4]])geo.setAttribute(key,new T.BufferAttribute(new Float32Array(total*k),k).setUsage(T.DynamicDrawUsage));
  const node=mesh(root,geo,mat);node.frustumCulled=false;
  return {geo,p:attrs.position.array,n:attrs.normal.array,flow:attrs.worked.array,uv:attrs.uv.array,
    mark(){attrs.position.needsUpdate=attrs.normal.needsUpdate=attrs.worked.needsUpdate=true}};
}
const shape=[[0,0,1,0],[.47,.135,.866,.5],[.865,.50,.5,.866],[1,1,0,1]];
const lip=[...shape,...shape.map(([a,b,c,d])=>[a,-b,-c,d]).reverse()];

export function tubeView(root,solver,finish,rig){
  const {A,S}=solver.blank,n=A*7,m=S*14;
  const {x,w}=tubeBasis(solver.blank,n,m);
  const skin=sheet(root,finish.outer,n,m,true),bore=sheet(root,finish.bore,n,m,false);
  const faces=[sheet(root,finish.rim,lip.length-1,m,false),sheet(root,finish.rim,lip.length-1,m,true)];
  const fields=[skin,bore,...faces];
  const first=solver.packPose(),tape=[first];
  const controls=new Float32Array(first.length),row=new Float32Array(S*8),drow=new Float32Array(S*3);
  const path=new Float32Array(12*(m+1));
  for(const obj of fields){
    const uv=obj.uv;
    for(let k=0;k<uv.length;k+=2)uv[k+1]=w[k/2%(m+1)].uv;
  }
  function evaluate(i){
    const {i:k,a,b,c,da,db,dc}=x[i];
    const stride=S*8;
    for(let j=0;j<S;j++){
      const u=8*j,o=k*stride+u;
      for(let h=0;h<8;h++){
        const l=controls[o+h],mid=controls[o+h+stride],r=controls[o+h+2*stride];
        row[u+h]=a*l+b*mid+c*r;
        if(h<3)drow[3*j+h]=da*l+db*mid+dc*r;
      }
    }
    let high=-1.e3,low=1.e3,half=0,center=0;
    for(let s=0;s<=m;s++){
      const {r0,r1,r2,a,b,c,da,db,dc,flip0,flip2,side}=w[s];
      const p=12*s;
      for(let j=0;j<8;j++){
        path[p+j]=a*row[r0+j]+b*row[r1+j]+c*row[r2+j];
      }
      path[p+2]=side*(a*flip0*row[r0+2]+b*row[r1+2]+c*flip2*row[r2+2]);
      const dy=side*(da*row[r0+1]+db*row[r1+1]+dc*row[r2+1]);
      const dz=da*flip0*row[r0+2]+db*row[r1+2]+dc*flip2*row[r2+2];
      const dx=side*(da*row[r0]+db*row[r1]+dc*row[r2]);
      const lo=3*(r0>>3),md=3*(r1>>3),hi=3*(r2>>3);
      const ux=a*drow[lo]+b*drow[md]+c*drow[hi];
      const uy=a*drow[lo+1]+b*drow[md+1]+c*drow[hi+1];
      const uz=side*(a*flip0*drow[lo+2]+b*drow[md+2]+c*flip2*drow[hi+2]);
      const qx=uy*dz-uz*dy,qy=uz*dx-ux*dz,qz=ux*dy-uy*dx;
      const factor=1/max(1.e-8,sqrt(qx*qx+qy*qy+qz*qz));
      path[p+8]=qx*factor;path[p+9]=qy*factor;path[p+10]=qz*factor;
      high=max(high,path[p+1]);low=min(low,path[p+1]);half=max(half,path[p+2]);center+=path[p];
    }
    finish.profile(i,n,center/(m+1),low,high,half);
  }
  function contour(i){
    const edge=i===0||i===n,sign=i===0?-1:1,face=faces[i===0?0:1];
    for(let j=0;j<=m;j++){
      const p=j*12,u=i*(m+1)+j,k=3*u,r=4*u;
      const h=path[p+3]*.5,work=path[p+4],wear=path[p+5]+path[p+6];
      const stress=path[p+7];
      const nx=path[p+8],ny=path[p+9],nz=path[p+10];
      let cx=path[p],cy=path[p+1],cz=path[p+2],ax=0,ay=0,az=0,bevel=0;
      const top=12*(j<=m/2?m/2-j:3*m/2-j);
      // Project the separation of opposite walls along the local normal.
      const clearance=max(.01,(path[p]-path[top])*nx+(path[p+1]-path[top+1])*ny+2*cz*nz-h-.5*path[top+3]);
      if(edge){
        const prev=j?j-1:m-1,next=j<m?j+1:1;
        const dx=path[12*next]-path[12*prev],dy=path[12*next+1]-path[12*prev+1],dz=path[12*next+2]-path[12*prev+2];
        const len=sign/max(.000001,sqrt(dx*dx+dy*dy+dz*dz));
        ax=(dy*nz-dz*ny)*len;ay=(dz*nx-dx*nz)*len;az=(dx*ny-dy*nx)*len;
        const t=w[j].uv*PI*2;
        bevel=.174+.014*sin(37*t)+.007*cos(83*t);
        const rough=.027*cos(63*t)+.02*sin(21*t)+.011*cos(46*t);
        const inset=bevel+rough;
        cx-=ax*inset;cy-=ay*inset;cz-=az*inset;
        for(let l=0;l<lip.length;l++){
          const [f,g,v,z]=lip[l],off=bevel*f;
          const rad=l<4?h-bevel*g:-h-bevel*g;
          const id=l*(m+1)+j,t=3*id;
          face.p[t]=cx+nx*rad+ax*off;face.p[t+1]=cy+ny*rad+ay*off;face.p[t+2]=cz+nz*rad+az*off;
          face.n[t]=nx*v+ax*z;face.n[t+1]=ny*v+ay*z;face.n[t+2]=nz*v+az*z;
          face.flow[id*4]=work;face.flow[id*4+1]=wear;face.flow[id*4+2]=stress;face.flow[id*4+3]=clearance;
        }
      }
      skin.p[k]=cx+nx*h;skin.p[k+1]=cy+ny*h;skin.p[k+2]=cz+nz*h;
      skin.n[k]=nx;skin.n[k+1]=ny;skin.n[k+2]=nz;
      bore.p[k]=cx-nx*h;bore.p[k+1]=cy-ny*h;bore.p[k+2]=cz-nz*h;
      bore.n[k]=-nx;bore.n[k+1]=-ny;bore.n[k+2]=-nz;
      skin.flow[r]=bore.flow[r]=work;skin.flow[r+1]=bore.flow[r+1]=wear;
      skin.flow[r+2]=bore.flow[r+2]=stress;skin.flow[r+3]=bore.flow[r+3]=clearance;
    }
  }
  let last=-1,prev=null;
  function draw(s){
    rig(s);
    finish.track(s);
    const j=s.i|0,lo=tape[j]||first,hi=tape[j+1]||lo;
    if(s.i===last||(lo===hi&&prev===lo))return;
    if(lo===hi||s.i===j)controls.set(lo);
    else for(let k=0;k<lo.length;k++)controls[k]=lo[k]+(hi[k]-lo[k])*(s.i-j);
    prev=lo===hi?lo:null;last=s.i;
    for(let i=0;i<=n;i++){evaluate(i);contour(i)}
    for(const f of fields)f.mark();
  }
  draw({i:0});
  return {draw,capture(s,pose){tape[s.i]=pose||first},reset(){last=-1;prev=null}};
}
