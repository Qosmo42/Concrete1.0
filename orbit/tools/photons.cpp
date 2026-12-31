// Forward radiant transfer for the workbench. A ray is sampled in the
// projected disk of one marble. Its first valid break state is determined
// by the blockers upstream. After transmission we follow its two histories
// with and without any further marble. Units are mm, wavelengths in air.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdint>
#include <vector>
#include <chrono>
using namespace std;
constexpr double pi=3.14159265358979323846;
struct V{
  double x,y,z;
  V operator+(V a)const{return {x+a.x,y+a.y,z+a.z};}
  V operator-(V a)const{return {x-a.x,y-a.y,z-a.z};}
  V operator*(V a)const{return {x*a.x,y*a.y,z*a.z};}
  V operator*(double s)const{return {x*s,y*s,z*s};}
  double dot(V a)const{return x*a.x+y*a.y+z*a.z;}
  double radial()const{return x*x+z*z;}
  V cross(V a)const{return {y*a.z-z*a.y,z*a.x-x*a.z,x*a.y-y*a.x};}
  V unit()const{return *this*(1./sqrt(max(1e-20,dot(*this))));}
  double Y()const{return .2126*x+.7152*y+.0722*z;}
};
V read(){V a;scanf("%lf%lf%lf",&a.x,&a.y,&a.z);return a;}
struct Light{V p,x,y,n,flux;};
struct Orb{
  V p,A,B,C;
  double radius;int h;
  V core(V a)const{return {A.dot(a),B.dot(a),C.dot(a)};}
};
struct Cell{float r,g,b,x,y,z;};
static vector<Cell> frame;
static Orb orbs[8];static Light lights[10];
static int side,levels,total,sources,samples;
static double heights[32],die,stem,pixels;
static const V dyes[]={{.949,.029,.008},{.005,.48,.248},{.028,.132,.837},
  {1.,.48,.005},{.776,.014,.102},{.011,.359,.871},{.985,.225,.002}};
double sq(double x){return x*x;}
double fade(double a,double b,double x){
  double t=clamp((x-a)/(b-a),0.,1.);return t*t*(3-2*t);
}

// The vane and skirt use the same coordinates as in marbles.js.
V inclusion(const Orb& orb,V origin,V dir,double depth){
  V p=orb.core(origin),v=orb.core(dir),metric={1.,.391,1.};
  double A=v.dot(v*metric),B=p.dot(v*metric),C=p.dot(p*metric)-.481;
  double rad=B*B-A*C;
  if(rad<=0)return {1,1,1};
  double lo=max(0.,(-B-sqrt(rad))/A),hi=min(depth,(-B+sqrt(rad))/A);
  if(hi<=lo)return {1,1,1};
  int steps=max(3,int(ceil((hi-lo)*23.)));
  double ds=(hi-lo)/steps,h=orb.h,constant=.85+.33*sin(2.1*h);
  double pigment=0,second=0;
  for(int j=0;j<steps;j++){
    V a=p+v*(lo+(j+.5)*ds);
    if(a.radial()>.428)continue;
    double twist=(constant+.22*a.y)*a.y+.046*sin(a.y*5.+h);
    double r=cos(twist),s=sin(twist);
    double x=a.x+.022*sin(a.y*3.7),z=a.z+.024*cos(a.y*4.3+h);
    double m=r*x-s*z;
    double span=sqrt(max(0.,1.-1.077*a.y*a.y))*(.395+.091*sin(h+.86*a.y));
    if(abs(m)>=span)continue;
    double l=s*x+r*z-.083*(1.-m*m*4.)-.026*sin(3.*a.y+m*5.+h);
    if(abs(l)>.31)continue;
    double w=abs(l)-(.057+.022*cos(9.*m+h))*sqrt(max(0.,1.-sq(m/span)));
    pigment+=fade(-.015,.019,-w)*fade(0.,.045,span-abs(m));
    double skirt=.038+.018*sin(3.*a.y+h);
    double b=l+copysign(.101+abs(m)*.25,m);
    second+=fade(-.012,.014,skirt-abs(b))*fade(.04,.119,abs(m))*fade(-.008,.044,span*.947-abs(m));
  }
  auto clear=[](V d,double strength){
    return V{exp(-strength*(1.-d.x*.738)),exp(-strength*(1.-d.y*.738)),exp(-strength*(1.-d.z*.738))};
  };
  V sub=orb.h==1||orb.h==4?V{.976,.566,.033}:dyes[(orb.h+(orb.h==0?2:4))%7];
  return clear(dyes[orb.h],pigment*ds*22.4)*clear(sub,second*ds*15.31);
}
double intersect(int id,V p,V v){
  const Orb& g=orbs[id];
  V a=g.p-p;double t=a.dot(v),h=t*t+sq(g.radius)-a.dot(a);
  if(t<=0.||h<=0.)return 1.e6;
  double d=t-sqrt(h);
  return d>.002?d:1.e6;
}
double fresnel(double c,double ct,double n){
  return .5*(sq((c-n*ct)/(c+n*ct))+sq((ct-n*c)/(ct+n*c)));
}
uint64_t deposits=0,traces=0;
void tile(int first,int last,int height,V p,V flux,V v){
  if(first>last||p.y<0||v.y>=-.012)return;
  V hit=p-v*(p.y/v.y);
  double px=hit.x*pixels+.5*side-.5,pz=hit.z*pixels+.5*side-.5;
  if(px<0||pz<0||px>=side-1||pz>=side-1)return;
  int x=int(px),z=int(pz);
  px-=x;pz-=z;
  V m=v*(-flux.Y());
  int stride=side*side;
  for(int state=first;state<=last;state++){
    Cell *a=frame.data()+stride*(state*levels+height)+z*side+x;
    auto add=[&](Cell* f,double weight){
      f->r+=flux.x*weight;f->g+=flux.y*weight;f->b+=flux.z*weight;
      f->x+=m.x*weight;f->y+=m.y*weight;f->z+=m.z*weight;
    };
    add(a,(1.-px)*(1.-pz));add(a+1,px*(1.-pz));
    add(a+side,(1.-px)*pz);add(a+side+1,px*pz);
  }
  deposits++;
}
void fly(int first,int last,int height,int i,V p,V ray,double index,V flux,int steps){
  if(steps>=4||last<first||flux.Y()<1.e-12)return;
  const Orb &g=orbs[i];
  ++traces;
  V n=(p-g.p).unit();
  double c=clamp(-n.dot(ray),.0001,1.),ct=sqrt(1.-(1.-c*c)/sq(index));
  V inside=ray*(1./index)+n*(c/index-ct);
  double distance=2.*ct;
  V farN=n+inside*distance;
  double eta=1.-fresnel(c,ct,index);
  flux=flux*inclusion(g,n,inside,distance)*sq(eta);
  flux=flux*V{exp(-.086*distance),exp(-.024*distance),exp(-.045*distance)};
  ray=inside*index+farN*(c-index*ct);
  p=g.p+farN*g.radius;
  if(ray.y>=.6)return;
  while(first<=last){
    double dist=ray.y<0?-p.y/ray.y:1.e5;
    int next=-1;
    for(int j=first;j<total;j++)if(j!=i){
      double t=intersect(j,p,ray);
      if(t<dist){dist=t;next=j;}
    }
    if(next<0){tile(first,last,height,p,flux,ray);return;}
    fly(first,min(next,last),height,next,p+ray*dist,ray,index,flux,steps+1);
    first=next+1;
  }
}
double leaveTime(V p,V v,double r){
  double a=v.radial(),b=p.x*v.x+p.z*v.z;
  double k=b*b+(r*r-p.radial())*a;
  if(k<0)return -1e4;
  return (sqrt(k)-b)/max(a,1e-9);
}
void trace(int i,int type,const double* u){
  const Orb& g=orbs[i];const Light &l=lights[type];
  V d,energy;
  if(type==sources-1){
    double y=u[2],b=2*pi*u[3],r=sqrt(1.-y*y);
    d={r*cos(b),y,r*sin(b)};
    energy=V{.216,.231,.246};
  }else if(type>=sources-4){
    d=(l.p+l.x*(u[2]-.5)+l.y*(u[3]-.5)).unit();
    energy=l.flux;
  }else{
    V point=l.p+l.x*(u[2]-.5)+l.y*(u[3]-.5);
    V delta=point-g.p;d=delta.unit();
    energy=l.flux*(max(0.,-l.n.dot(d))/delta.dot(delta));
  }
  if(d.y<.014||energy.Y()<1e-5)return;
  V a=d.cross({0.,1.,0.}).unit(),b=d.cross(a);
  double radius=sqrt(u[0]),phi=2*pi*u[1];
  V n=d*sqrt(1.-u[0])+a*(radius*cos(phi))+b*(radius*sin(phi));
  V p=g.p+n*g.radius;
  int first=0;
  for(int j=0;j<total;j++)if(j!=i&&intersect(j,p,d)<1.e5)first=j+1;
  if(first>i)return;
  // Clearance of this incident ray against each component of the tool.
  double gap=p.y+max({leaveTime(p,d,die)*d.y,leaveTime(p,d,stem+6)*d.y-17.,
     leaveTime(p,d,stem+15)*d.y-48.,leaveTime(p,d,94.5)*d.y-50.,
     leaveTime(p,d,96.)*d.y-110.});
  int h=0;while(h<levels-1&&heights[h]<gap)h++;
  double spectrum=2*u[4]-1.;
  V rgb={4.*max(0.,-spectrum),2.*(1.-abs(spectrum)),4.*max(0.,spectrum)};
  double index=1.5178+.00673*spectrum+.0015*spectrum*spectrum;
  double factor=pi*sq(g.radius*pixels)*sources/samples;
  fly(first,i,h,i,p,d*(-1.),index,energy*rgb*factor,0);
}
int main(){
  scanf("%d%d%d%d%d%lf%lf%lf",&total,&side,&levels,&samples,&sources,&pixels,&die,&stem);
  if(total>8||sources>10||levels>32)return 2;
  for(int i=0;i<levels;i++)scanf("%lf",heights+i);
  for(int i=0;i<total;i++){
    auto& g=orbs[i];g.p=read();g.A=read();g.B=read();g.C=read();
    scanf("%lf%d",&g.radius,&g.h);
  }
  for(int i=0;i<sources;i++){
    auto& l=lights[i];l.p=read();l.x=read();l.y=read();l.n=read();l.flux=read();
  }
  frame.resize(size_t(total)*levels*side*side);
  auto start=chrono::steady_clock::now();
  double alpha[5];double base=1.1347241384015194;
  for(int k=0;k<5;k++)alpha[k]=pow(base,-1-k);
  for(int i=0;i<total;i++){
    double u[10][5];
    for(int j=0;j<sources;j++)for(int k=0;k<5;k++){
      double t=(i+.379+j*.237)*alpha[k]*373.7113;
      u[j][k]=t-floor(t);
    }
    for(int s=0;s<samples;s++){
      const int t=s%sources;
      for(int j=0;j<5;j++){
        u[t][j]+=alpha[j];if(u[t][j]>=1)u[t][j]-=1.;
      }
      trace(i,t,u[t]);
    }
    fprintf(stderr,"Orb %d %llu segments, %llu contributions in %.2fs\n",i,
       (unsigned long long)traces,(unsigned long long)deposits,chrono::duration<double>(chrono::steady_clock::now()-start).count());
  }
  return fwrite(frame.data(),sizeof(Cell),frame.size(),stdout)==frame.size()?0:3;
}
