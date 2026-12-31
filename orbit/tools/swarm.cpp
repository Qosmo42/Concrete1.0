// Unilateral contacts for very small ejecta against the recorded moving
// boundary. The fine population samples velocity at each contact including
// rotation. Its momentum does not drive the heavy bodies in this pass.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <vector>
#include <chrono>
using std::clamp;
using std::max;
using std::min;
using std::abs;
using std::vector;
namespace chrono=std::chrono;
struct V{
  float x,y,z;
  V operator+(V a)const{return {x+a.x,y+a.y,z+a.z};}
  V operator-(V a)const{return {x-a.x,y-a.y,z-a.z};}
  V operator*(float a)const{return {x*a,y*a,z*a};}
  float dot(V a)const{return x*a.x+y*a.y+z*a.z;}
  V cross(V a)const{return {y*a.z-z*a.y,z*a.x-x*a.z,x*a.y-y*a.x};}
  float norm()const{return sqrtf(dot(*this));}
  float radial()const{return sqrtf(x*x+z*z);}
  V unit()const{return *this*(1.f/max(norm(),1.e-8f));}
};
struct Quat{
  V v;float w;
  Quat blend(Quat a,float t)const{
    Quat q{v+(a.v-v)*t,w+(a.w-w)*t};
    float h=1.f/sqrtf(max(1.e-15f,q.v.dot(q.v)+q.w*q.w));
    return {q.v*h,q.w*h};
  }
  V spin(Quat next,float hz)const{return (next.v*w-v*next.w+v.cross(next.v))*(2.f*hz);}
};
struct Matrix{
  V a,b,c;
  void set(Quat q){
    float x=q.v.x,y=q.v.y,z=q.v.z,w=q.w;
    a={1-2*(y*y+z*z),2*(x*y-w*z),2*(x*z+w*y)};
    b={2*(x*y+w*z),1-2*(x*x+z*z),2*(y*z-w*x)};
    c={2*(x*z-w*y),2*(y*z+w*x),1-2*(x*x+y*y)};
  }
  V fwd(V p)const{return {a.dot(p),b.dot(p),c.dot(p)};}
  V inv(V p)const{return a*p.x+b*p.y+c*p.z;}
};
struct Pose{V p;Quat q;};
struct Disk{int i,j,k,n;V center;float radius,extent;};
struct Plane{V n;float offset;};
struct Body{Disk shape;Matrix orientation;V p,v,w;float limit,dynamic;};
struct Grain{int frame,kind;V p,v;float size,aspect,color,scale,e,drag,slip;};
struct State{V p;float travel;};
struct Click{float time;V p;float speed,radius;int grain,source;};
template<class T>void load(T& a){if(fread(&a,sizeof(T),1,stdin)!=1)exit(3);}
template<class T>vector<T> load(int n){
  vector<T> result(n);
  if(fread(result.data(),sizeof(T),n,stdin)!=size_t(n))exit(3);
  return result;
}
template<class T>void save(const vector<T>& row){if(fwrite(row.data(),sizeof(T),row.size(),stdout)!=row.size())exit(4);}
const int cols=54;
const float unit=8.f;
int grid(float v){return clamp(int(v/unit+cols*.5f),0,cols-1);}
vector<int> cells[cols*cols];
vector<Plane> clip;
vector<Body> bodies;
vector<Pose> frames;
vector<V> halfEnvelope;
vector<float> gaps;
vector<Click> clicks;
int hz,count,ticks,divs;
float dt,die,offsetX=0,headHeight=16.99f,race=0,raceHeight=0;
bool stepped=false,lamina=false;
uint64_t touched=0,glanced=0,brushed=0;

void moveBody(int i,int frame,float phase){
  Body& g=bodies[i];
  const Disk& d=g.shape;
  if(frame<d.i||frame>=d.j)return;
  Pose a=frames[frame*count+i],b=frames[min(frame+1,d.j-1)*count+i];
  g.p=a.p+(b.p-a.p)*phase;
  if(!halfEnvelope.empty()){
    V v=halfEnvelope[frame*count+i],u=halfEnvelope[min(frame+1,d.j-1)*count+i];
    V h=v+(u-v)*phase;
    clip[d.k].offset=clip[d.k+1].offset=h.x;
    // A lamina has just one pair of parallel skins. Its remaining
    // polygon planes retain the original, irregular footprint.
    if(h.y>=0.f){
      clip[d.k+2].offset=clip[d.k+3].offset=h.y;
      clip[d.k+4].offset=clip[d.k+5].offset=h.z;
    }
  }
  float s=d.extent+1.78f;
  if(abs(g.p.x)>214+s||abs(g.p.z)>214+s||g.p.y< -39-s||g.p.y>274+s)return;
  g.orientation.set(a.q.blend(b.q,phase));
  g.v=(b.p-a.p)*hz;g.w=a.q.spin(b.q,hz);
  g.limit=s*s;
  g.dynamic=g.v.dot(g.v)+g.w.dot(g.w)*d.extent*d.extent;
  const int l=grid(g.p.x-s),r=grid(g.p.x+s),m=grid(g.p.z-s),n=grid(g.p.z+s);
  for(int k=m;k<=n;k++)for(int j=l;j<=r;j++)cells[k*cols+j].push_back(i);
}
struct Particle{
  Grain seed;
  V p,v;float travelled=0;
  int sleep=0,unchanged=0;bool ended=false;
  bool base=false,quiet=false,lodged=false;
  int support=-1;
  V anchor{};int stillFor=0;
  float speed=0,lastSound=-1;int source=0;
  vector<State> output;
  void put(){
    // Sand pinched on opposite sides can alternate between two nearly
    // coincident supports. Travel accumulated by those projections is
    // not rolling. Use static friction until a neighbouring body moves.
    const int n=int(output.size());
    if(!lodged&&n>=12&&travelled-output[n-12].travel>1.4f){
      const V center=output[n-12].p;
      float drift=(p-center).dot(p-center);
      for(int j=n-11;j<n;j++){
        const V d=output[j].p-center;
        drift=max(drift,d.dot(d));
      }
      if(drift<.126f){
        sleep=12;lodged=true;v={0,0,0};
        travelled=output.back().travel;
      }
    }
    if(!output.empty()){
      auto a=output.back();
      auto d=p-a.p;
      if(d.dot(d)<.00001f&&abs(a.travel-travelled)<.002f){p=a.p;travelled=a.travel;unchanged++;}
      else unchanged=0;
    }
    output.push_back({p,travelled});
  }
  void recoil(V velocity,V n,float e,float friction,int owner){
    V u=v-velocity;
    float a=u.dot(n);
    if(a>=0.)return;
    float delta=-(1.f+e)*a;
    V across=u-n*a;
    float slip=friction*delta;
    v=v+n*delta-across*min(.965f,slip/max(.01f,across.norm()));
    if(-a>speed){speed=-a;source=owner;}
  }
  void steel(float gap,float fall){
    const float size=seed.size;
    float rho=p.radial(),hx=p.x-offsetX,rr=sqrtf(hx*hx+p.z*p.z);
    if(p.y+size>gap&&p.y-size<gap+headHeight&&rr<die+size){
      float side=rr-die,top=gap-p.y;
      V face={0,-1,0};
      float sep=top;
      if(side>top&&rr>.001f){
        face={hx/rr,0,p.z/rr};sep=side;
      }
      if(side>0&&top>0){
        sep=sqrtf(side*side+top*top);
        face=V{hx*side/rr,-top,p.z*side/rr}.unit();
      }
      if(sep<size){
        p=p+face*(size-sep);
        recoil({0,fall,0},face,.91f*seed.e,.42f,-2);
      }
    }
    if(race>0){
      // The sprung steel ring has two radial walls and a flat top. A
      // chip can get over it and return to the bed outside the guard.
      if(rho+size>race&&rho-size<race+7.44f&&p.y-size<raceHeight&&p.y> -size){
        float inner=rho+size-race,outer=race+7.44f-rho+size,roof=raceHeight+size-p.y;
        V n={0,1,0};
        float move=roof;
        if(inner<move){move=inner;n={-p.x/rho,0,-p.z/rho};}
        if(outer<move){move=outer;n={p.x/rho,0,p.z/rho};}
        p=p+n*(move+.00004f);
        recoil({0,0,0},n,seed.e*.963f,seed.slip,-5);
        if(n.y>.7f&&v.y<8){base=true;v.y=0;v=v*max(0.f,1.f-dt*1517.f/max(.012f,v.radial()));}
      }
      auto neck=[&](float r,float h,float top){
        if(rr>r+size||p.y+size<h+gap||p.y-size>gap+top)return;
        V n={0,-1,0};float move=p.y+size-gap-h;
        if(r+size-rr<move&&rr>.001f){move=r+size-rr;n={hx/rr,0,p.z/rr};}
        if(gap+top+size-p.y<move){move=gap+top+size-p.y;n={0,1,0};}
        p=p+n*(move+.00011f);rr=sqrtf((p.x-offsetX)*(p.x-offsetX)+p.z*p.z);
        recoil({0,fall,0},n,.91f*seed.e,.42f,-2);
      };
      neck(31.f,11.32f,18.32f);neck(25.f,16.32f,40.32f);
      neck(40.f,38.32f,46.32f);neck(93.f,45.77f,116.f);
      rho=p.radial();
    }
    if(stepped&&p.y> -159){
      // A rebounding chip can return inwards below the level of the top
      // disk. Resolve the perimeter first so it cannot enter the plinth.
      auto barrier=[&](float x,float z,float radius,float height){
        if(p.y-size>=height)return;
        float a=p.x-x,b=p.z-z;
        float r=sqrtf(a*a+b*b),dx=radius+size-r,dy=height+size-p.y;
        if(r<.0004f||dx<=0||dx>=dy)return;
        V n={a/r,0,b/r};
        p=p+n*(dx+.00007f);
        recoil({0,0,0},n,.85f*seed.e,seed.slip,-3);
      };
      for(float x:{-269.f,269.f}){
        barrier(x,-42,38.f,478.f);
        barrier(x,-42,56.f,-5.f);
        barrier(x,-42,60.f,-44.f);
      }
      if(p.y<size){
        barrier(0,0,193.f,0.f);
        barrier(0,0,195.f,-1.38f);
        barrier(0,0,201.f,-38.5f);
        barrier(0,0,209.f,-49.f);
      }
      rho=p.radial();
    }
    float floorHeight=rho<=193.f?0.f:rho<=201.f?-38.f:rho<=209.f?-49.f:
        (abs(p.x)<465&&abs(p.z+12)<232?-61.25f:-662.f);
    if(stepped){
      if(rho>193.f&&rho<=195.f)floorHeight=-1.38f;
      else if(rho>195.f&&rho<=201.f)floorHeight=-38.5f;
      if(rho>209.f&&abs(p.x)<475&&abs(p.z+19)<252.5f&&floorHeight<-61.25f)floorHeight=-79.f;
      for(float x:{-269.f,269.f}){
        float h=(p.x-x)*(p.x-x)+(p.z+42)*(p.z+42);
        if(h<56*56)floorHeight=-5;
        else if(h<60*60)floorHeight=-44;
      }
    }
    if(p.y<floorHeight+size&&p.y>floorHeight-6){
      p.y=floorHeight+size;
      recoil({0,0,0},{0,1,0},seed.e,seed.slip,-1);
      if(v.y<19){
        v.y=0;float u=v.radial();
        v=v*max(0.f,1.f-dt*(940.f+580.f*seed.slip)/max(.012f,u));base=true;
      }
    }
  }
  void step(int grain,float time,float gap,float fall){
    const V prev=p;
    const float radius=seed.size*seed.scale;
    bool still=sleep>=12;
    if(still&&lamina&&p.y>seed.size+.009f){
      // A crumb can jam between two moving chips before they separate.
      // A low current speed alone gives no guarantee that its old support
      // is still there. Check the actual half spaces under the particle.
      bool held=false;
      if(support>=0){
        const Body& b=bodies[support];
        V local=b.orientation.inv(p-b.p);
        const auto& d=b.shape;
        float clearance=radius+.027f;
        held=true;
        for(int j=d.k;j<d.k+d.n;j++){
          const auto& plane=clip[j];
          if(local.dot(plane.n)>plane.offset+clearance){held=false;break;}
        }
      }
      if(!held||(p.y+seed.size>gap+.009f&&p.radial()<die)){
        still=false;sleep=0;lodged=false;
      }
    }
    if(still&&support>=0){
      const auto& b=bodies[support];
      if(time*hz>=b.shape.j||b.dynamic>(lodged?1120.f:58.f)){
        still=false;sleep=0;lodged=false;
      }
    }
    if(!still){
      support=-1;
      v=v*(1.f/(1.f+dt*seed.drag*v.norm()));v.y-=dt*9810.f;
      p=p+v*dt;base=false;
    }
    speed=0;quiet=true;
    if(abs(p.x)<214&&abs(p.z)<214&&p.y> -38&&p.y<270){
      const auto& near=cells[grid(p.z)*cols+grid(p.x)];
      float debt=0.f;
      for(int i:near){
        const Body& body=bodies[i];
        if(still&&body.dynamic<(lodged?1032.f:42.f))continue;
        const V arm=p-body.p;
        if(arm.dot(arm)>body.limit)continue;
        const Disk& d=body.shape;
        const V local=body.orientation.inv(arm);
        V from=local-d.center;
        if(from.dot(from)>(d.radius+radius)*(d.radius+radius))continue;
        float dist=from.norm()-d.radius;
        V normal=from.unit();
        for(int j=d.k;j<d.k+d.n;j++){
          const Plane& cut=clip[j];
          const float space=local.dot(cut.n)-cut.offset;
          if(space>dist){dist=space;normal=cut.n;}
          if(dist>=radius)break;
        }
        if(dist>=radius)continue;
        // At a primary fracture the powder starts inside the packed
        // cone. Wait for free surface before coupling to another face.
        if(dist<-radius*.31f&&time*hz-seed.frame<1.12f)continue;
        if(still&&dist>radius-.018f)continue;
        if(dist<-radius-.91f)continue;
        normal=body.orientation.fwd(normal);
        V u=body.v+body.w.cross(arm);
        if(still&&normal.dot(u)<(lodged?24.f:4.f))continue;
        if(u.dot(u)>49.f)quiet=false;
        const float impulse=min(1.f,1981.f/max(.001f,u.norm()));
        u=u*impulse;
        float move=min(radius-dist,max(.0f,.37f-debt));
        if(move<=0)break;
        p=p+normal*move;debt+=move;
        if(still){sleep=0;still=false;base=false;lodged=false;}
        if(normal.y>.28f)support=i;
        touched++;if(!d.n)glanced++;
        recoil(u,normal,seed.e*.84f,.413f,i);
        if(u.dot(u)>.5f&&dist>.0f){
          float adhesion=min(.118f,move/(.01f+radius)*.18f);
          v=v+(u-v)*adhesion;
        }
      }
    }
    if(still)return;
    steel(gap,fall);
    if(v.dot(v)>6700.f*6700.f)v=v*(6700.f/v.norm());
    if(speed>96.f&&seed.size>(race>0?.077f:.343f)&&time-lastSound>.0061f&&p.radial()<226){
      clicks.push_back({time,p,speed,seed.size,grain,source});lastSound=time;
    }
    if(base&&v.dot(v)<.1f){sleep++;v={0,0,0};support=-1;}
    else sleep=0;
    if((support>=0||base)&&quiet&&v.dot(v)<36.f*36.f&&(anchor-p).dot(anchor-p)<.005f){
      if(++stillFor>=int(.044f/dt)){sleep=12;v={0,0,0};}
    }else{anchor=p;stillFor=0;}
    const auto delta=p-prev;
    travelled+=delta.norm();
    if(p.y< -209.f||abs(p.x)>564.f||abs(p.z)>437.f)ended=true;
  }
};
int main(int argc,char**argv){
  if(argc>=2)offsetX=std::atof(argv[1]);
  if(argc>=3)headHeight=std::atof(argv[2]);
  if(argc>=4)stepped=std::atoi(argv[3])!=0;
  if(argc>=6){race=std::atof(argv[4]);raceHeight=std::atof(argv[5]);}
  int shapes,n;load(ticks);load(hz);load(divs);load(count);load(shapes);load(n);load(die);
  if(ticks<1||hz<1||divs<1||count<1||n<1||n>2e5||shapes<0||shapes>1e6)return 2;
  dt=1.f/(hz*divs);
  gaps=load<float>(ticks);
  frames=load<Pose>(ticks*count);clip=load<Plane>(shapes);
  const auto model=load<Disk>(count);
  for(auto& a:model){Body b{};b.shape=a;bodies.push_back(b);}
  const auto seeds=load<Grain>(n);
  if(argc>=7&&std::atoi(argv[6])!=0)halfEnvelope=load<V>(ticks*count);
  lamina=!halfEnvelope.empty()&&halfEnvelope[0].y<0.f;
  vector<Particle> list(n);
  vector<int> active;vector<vector<int>> events(ticks);
  for(int i=0;i<n;i++){
    auto& a=list[i];a.seed=seeds[i];a.p=a.seed.p;a.v=a.seed.v;
    events.at(a.seed.frame).push_back(i);
  }
  const auto start=chrono::steady_clock::now();
  for(int k=0;k<ticks;k++){
    for(int i:events[k])active.push_back(i);
    if(active.empty())continue;
    for(int i:active){
      auto& a=list[i];
      if(!a.ended||a.output.empty()||(a.output.back().p.y>-200.f&&a.p.y<=-200.f))a.put();
    }
    if(k>=ticks-1)break;
    for(int j=1;j<=divs;j++){
      float r=float(j)/divs;
      for(auto& cell:cells)cell.clear();
      for(int i=0;i<count;i++)moveBody(i,k,r);
      const float gap=gaps[k]+r*(gaps[k+1]-gaps[k]);
      const float u=(gaps[k+1]-gaps[k])*hz;
      for(int i:active)if(!list[i].ended)list[i].step(i,(k+r)/hz,gap,u);
    }
    if(k%240==0)fprintf(stderr,"t %d/%d %zu grains %llu contacts %.2fs\n",k,ticks,
      active.size(),(unsigned long long)touched,chrono::duration<double>(chrono::steady_clock::now()-start).count());
  }
  vector<int> header;uint64_t kept=0;
  for(auto& a:list){
    a.output.resize(a.output.size()-a.unchanged);header.push_back(int(a.output.size()));kept+=a.output.size();
    if(a.unchanged>=112)brushed++;
  }
  header.push_back(int(clicks.size()));
  save(header);
  for(auto& a:list)save(a.output);
  save(clicks);
  fprintf(stderr,"%d grains, %llu samples (%llu settled), %llu contacts (%llu uncut), %zu audible\n",
    n,(unsigned long long)kept,(unsigned long long)brushed,(unsigned long long)touched,(unsigned long long)glanced,clicks.size());
}
