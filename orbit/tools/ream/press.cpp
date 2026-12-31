// A layered crush model. Unknowns are interface heights y(x,z), in mm.
// Each column is solved as a contact-constrained tridiagonal system. The
// in-plane tension, crease memory and bending couple neighbouring columns.
// Pressure in kPa. The loose paper and densified paper have separate
// unloading paths, with the lowest attained caliper per cell as history.
#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdio>
#include <vector>
#include <chrono>
#include <cstdlib>
using namespace std;
using F=double;
static F sq(F a){return a*a;}
static F fourth(F a){return sq(a*a);}
static F clamp01(F a){return min(1.,max(0.,a));}
struct Config{
  int n,L,steps,cycles;
  F pitch,step,modulus,locking,memory,tension,stretch,bend,drag,tau,relax,loss,weight;
};
struct Fiber{
  F initial,mod,weak,memory,low,compress,slopeX,slopeZ,y,last,old,lag;
  F pressure,tangent,rate,crease;
};
static constexpr int M=96;
struct Stack{
  Config c;
  vector<Fiber> cells;
  vector<F> profile,load,stop;
  int n,L;
  F d,dd,punch,visco,bending;
  void init(FILE *in){
    int dims[4];
    F par[13];
    if(fread(dims,4,4,in)!=4||fread(par,8,13,in)!=13)abort();
    c={dims[0],dims[1],dims[2],dims[3],par[0],par[1],par[2],par[3],par[4],par[5],par[6],par[7],par[8],par[9],par[10],par[11],par[12]};
    n=c.n;L=c.L;d=c.pitch;dd=d*d;assert(L<M);
    cells.resize((L+1)*n*n);
    profile.resize(n*n);load.resize(n*n);stop.resize(c.steps);
    if(fread(stop.data(),8,c.steps,in)!=size_t(c.steps))abort();
    if(fread(profile.data(),8,n*n,in)!=size_t(n*n))abort();
    for(int i=0;i<n*n;i++){
      F y=0.;
      for(int a=1;a<=L;a++){
        auto& b=node(i,a);F p[4];
        if(fread(p,8,4,in)!=4)abort();
        y+=p[0];
        b.initial=p[0];
        b.mod=p[1]*c.modulus;
        b.weak=p[2];
        b.memory=c.memory*p[3];
        b.low=b.compress=1.;
        b.slopeX=b.slopeZ=0.;
        b.y=b.last=b.old=b.lag=y;
      }
    }
    visco=c.drag/c.step;
    bending=c.bend/(dd*dd);
  }
  Fiber& node(int i,int a){return cells[i*(L+1)+a];}
  void pressure(Fiber &b,F h){
    F s=h/b.initial;
    F r=min(b.low,s);
    // Plastic set grows faster once the embossed air channels are lost.
    F age=1.-r;
    F rec=1.-age*b.memory*(.34+.66*age);
    F a=c.locking,q=max(s-a,.006);
    if(s<rec){
      F high=fourth((1.-a)/q);
      F stable=fourth((1.-a)/(rec-a));
      F base=high-stable;
      F f=1.,df=0.;
      if(s>b.low&&age>1e-7){
        F denom=1./(rec-b.low);
        F w=clamp01((rec-s)*denom);
        f=.14+.86*w*w;df=1.72*w*denom;
      }
      b.pressure=b.mod*f*base;
      b.tangent=b.mod*(4.*high*f/q+base*df)/b.initial;
    }else{
      // A very loose interleaf bond smooths chatter near zero pressure.
      b.pressure=-.044*(s-rec);
      b.tangent=.044/b.initial;
    }
    b.compress=s;
  }
  void resist(int i,int k,F &g,F &diag){
    auto &b=node(i,k);
    F u=b.y;
    g=visco*(b.last-u)+c.tau*(b.lag-u);
    diag=visco+c.tau;
    int x=i%n,z=i/n;
    for(int side:{1,n}){
      int t=side==1?x:z;
      auto &lo=node(t>0?i-side:i,k);
      auto &hi=node(t+1<n?i+side:i,k);
      auto &ll=node(t>1?i-2*side:i,k);
      auto &hh=node(t+2<n?i+2*side:i,k);
      F plus=hi.y-u,minus=lo.y-u;
      if(t+1<n)plus-=side==1?b.slopeX:b.slopeZ;
      if(t>0)minus+=side==1?lo.slopeX:lo.slopeZ;
      F shear=(.941+.059*b.weak)/dd;
      F t1=c.tension,s1=c.stretch/dd;
      g+=shear*(t1*(plus+minus)+s1*(plus*sq(plus)+minus*sq(minus)));
      diag+=shear*(t1*((t>0)+(t+1<n))+3.*s1*(sq(plus)+sq(minus)));
      if(t>0&&t+1<n){g+=2.*bending*(hi.y+lo.y-2.*u);diag+=4.*bending;}
      if(t>1){g-=bending*(u-2.*lo.y+ll.y);diag+=bending;}
      if(t+2<n){g-=bending*(u-2.*hi.y+hh.y);diag+=bending;}
    }
  }
  F column(int i){
    F limit=punch+profile[i];
    F a[M],dx[M];
    a[0]=dx[0]=0.;
    auto *v=&node(i,0);
    for(int k=1;k<=L;k++)pressure(v[k],v[k].y-v[k-1].y);
    for(int k=1;k<=L;k++){
      auto &b=v[k];
      F g,diag;
      resist(i,k,g,diag);
      F under=b.tangent,above=k==L?0.:v[k+1].tangent;
      g+=b.pressure-(k==L?0.:v[k+1].pressure);
      F den=diag+under*(1.-a[k-1])+above;
      a[k]=above/den;dx[k]=(g+under*dx[k-1])/den;
      if(k==L){
        F diff=limit-b.y;
        load[i]=max(0.,(dx[k]-diff)*den);
        dx[k]=min(dx[k],diff);
      }
    }
    F alpha=c.relax;
    for(int k=L-1;k>0;k--)dx[k]+=a[k]*dx[k+1];
    for(int k=1;k<=L;k++){
      F move=dx[k-1]-dx[k];
      if(move>1e-8){
        F cap=v[k].y-v[k-1].y-c.locking*v[k].initial;
        alpha=min(alpha,.246*max(.0001,cap)/move);
      }
    }
    F residual=0.;
    for(int k=L;k>0;k--){
      residual=max(residual,abs(dx[k]));
      v[k].y+=alpha*dx[k];
    }
    return residual;
  }
  void step(F height,int j,FILE *stream){
    punch=height;
    for(int i=0;i<n*n;i++){
      F top=node(i,L).y;
      F ratio=min(1.,(punch+profile[i])/top);
      for(int k=1;k<=L;k++){
        auto& b=node(i,k);
        F estimate=b.y+.434*(b.y-b.last);
        b.old=b.last;b.last=b.y;
        b.y=ratio<1.?ratio*b.y:estimate;
      }
    }
    F residual=0.;
    for(int it=0;it<c.cycles;it++){
      residual=0.;
      for(int color=0;color<2;color++)for(int z=0;z<n;z++){
        int row=it&1?n-1-z:z;
        for(int x=(color+row)%2;x<n;x+=2)residual=max(residual,column(row*n+x));
      }
      if(it>=3&&residual<.000037)break;
    }
    F f=0,active=0,peak=0,mn=1.,defect=0,pressing=0,crumple=0,air=0,slip=0,energy=0;
    F creep=1.-exp(-c.step*4.38);
    vector<float> pose;
    pose.reserve(n*n*(L+1));
    for(int i=0;i<n*n;i++){
      F area=dd*(i%n==0||i%n==n-1?.5:1.)*(i/n==0||i/n==n-1?.5:1.);
      f+=load[i]*area*.001;
      if(load[i]>.001)active+=area;
      peak=max(peak,load[i]);
      auto *v=&node(i,0);
      defect=max(defect,v[L].y-punch-profile[i]);
      pose.push_back(0.);
      for(int k=1;k<=L;k++){
        auto &b=v[k];
        auto &lo=v[k-1];
        F h=b.y-lo.y;
        F h0=b.last-lo.last;
        pressure(b,h);F hmin=min(b.low,b.compress);
        mn=min(mn,hmin);
        F delta=b.low-hmin;
        pressing+=delta*b.initial*area;
        energy+=delta*b.initial*area*max(.0,b.pressure);
        b.low=hmin;
        b.lag+=creep*(b.y-b.lag);
        air+=area*abs(h-h0);
        for(int dir:{1,n}){
          if(dir==1?i%n==n-1:i/n==n-1)continue;
          auto &neighbor=node(i+dir,k);
          F slope=neighbor.y-b.y;
          F prev=neighbor.last-b.last;
          F &saved=dir==1?b.slopeX:b.slopeZ;
          // Crease curvature is retained on unloading, including partially
          // crushed material outside the central contact patch.
          F plastic=c.loss*(1.-b.low)*slope;
          if(abs(plastic)>abs(saved))saved=plastic;
          slip+=area*abs(sqrt(1.+slope*slope/dd)-sqrt(1.+prev*prev/dd));
          crumple+=area*abs(slope-prev)/d;
        }
        pose.push_back(float(b.y));
      }
    }
    F metrics[12]={f,active,peak,mn,defect,residual,pressing,crumple,air,slip,energy,punch};
    if(!isfinite(f+peak+slip)||mn<=c.locking||f>750000)abort();
    if(stream&&(fwrite(metrics,8,12,stream)!=12||fwrite(pose.data(),4,pose.size(),stream)!=pose.size()))abort();
    if(j%30==0||j+1==c.steps)printf("%d stroke %.3f N %.2f J %.5g residual %.4g contact %.4g\n",j,punch,f,mn,residual,defect);
  }
};
#ifndef RELEASE_TEST
int main(){
  FILE *in=fopen("config.bin","rb"),*out=fopen("positions.bin","wb");
  if(!in||!out)return 1;
  auto begin=chrono::steady_clock::now();
  Stack job;job.init(in);fclose(in);
  for(int i=0;i<job.c.steps;i++){job.step(job.stop[i],i,out);fflush(stdout);}
  fclose(out);
  printf("elapsed %.3f seconds\n",chrono::duration<double>(chrono::steady_clock::now()-begin).count());
}

#endif
