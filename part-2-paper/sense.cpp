#include <bits/stdc++.h>
using namespace std;
constexpr int W=84,H=90,N=W*H;
constexpr float D=6,dt=.0015;
struct P{float x,y,u,v;};
struct Face{float w,s,old;};
Face U[N],V[N];
int type[N];float mass[N];
float L[7],R[7],Z[]={0,40,100,150,210,260,300};
float interp(float *a,float y){for(int i=1;i<7;i++)if(y<Z[i])return a[i-1]+(a[i]-a[i-1])*max(0.f,(y-Z[i-1])/(Z[i]-Z[i-1]));return 216;}
float leftx[H],rightx[H];
inline void splat(Face*F,float x,float y,float&val,bool put){
 int i=x,j=y;float a=x-i,b=y-j;F+=j*W+i;
 float w[]={(1-a)*(1-b),a*(1-b),(1-a)*b,a*b};int idx[]={0,1,W,W+1};
 float sum=0,div=0;
 for(int k=0;k<4;k++){
  Face &f=F[idx[k]];
  if(put){f.w+=w[k];f.s+=val*w[k];}
  else if(f.w>0){sum+=w[k]*(f.s+.91f*(val-f.old));div+=w[k];}
 }
 if(!put&&div>0)val=sum/div;
}
int main(int argc,char**argv){
 for(int i=0;i<7;i++){cin>>L[i];}for(auto&x:R)cin>>x;
 float x0,r;cin>>x0>>r;string file=argv[1];bool save=file!="-";ofstream out;if(save)out.open(file,ios::binary);
 vector<P> p;
 for(int j=0;j<H;j++){leftx[j]=-interp(L,(j-1.5)*D);rightx[j]=interp(R,(j-1.5)*D);}
 for(float y=1.5;y<100;y+=3)for(float x=-229.5;x<230;x+=3)if(x>=-interp(L,y)&&x<=interp(R,y))p.push_back({x,y,0,0});
 int n=p.size();if(save)out.write((char*)&n,4);

 float center,halfwidth;cin>>center>>halfwidth;
 vector<int> sheet;
 for(int i=0;i<n;i++)if(p[i].y>97 && abs(p[i].x-center)<halfwidth)sheet.push_back(i);
 if(save){int m=sheet.size();out.write((char*)&m,4);out.write((char*)sheet.data(),m*4);}
int lo[145],hi[145];ifstream mask("bounds.dat");for(int j=0;j<145;j++)mask>>lo[j]>>hi[j];
 int hit[9]={};float peak=0;int cnt=0;vector<int> wet;float prev=330+r;
 float bottom=r+3;
 for(float z=r+3;z<146;z+=.25){
  bool fits=true;
  for(float dy=-r;dy<r;dy+=.5){
    float half=sqrtf(r*r-dy*dy)+2;
    if(x0-half < -interp(L,z+dy) || x0+half>interp(R,z+dy)){fits=false;break;}}
  if(fits){bottom=z;break;}
 }
 for(int step=0;step<340;step++){
 float t=dt*step,by=330+r-4905*t*t;
 float tc=sqrtf((330+r-bottom-32)/4905),dur=64/(9810*tc);
 if(t>=tc) by=bottom+32*powf(max(0.f,1-(t-tc)/dur),2);
 float bv=(by-prev)/dt;prev=by;
 memset(U,0,sizeof U);memset(V,0,sizeof V);memset(mass,0,sizeof mass);wet.clear();
 for(int j=0;j<H;j++)for(int i=0;i<W;i++){
  float x=(i+.5-42)*D,y=(j-1.5)*D;
  type[i+j*W]=(j<2||j>H-3||x<leftx[j]||x>rightx[j])?-1:((x-x0)*(x-x0)+(y-by)*(y-by)<r*r?-2:0);}
 for(auto &a:p){
  a.v-=9810*dt;
  float x=a.x/D+42,y=a.y/D+2;
  splat(U,x,y-.5,a.u,true);splat(V,x-.5,y,a.v,true);
  int k=int(x)+int(y)*W;
  if(type[k]==0){wet.push_back(k);type[k]=1;}
  mass[k]++;
 }
 for(int k:wet)for(int q=0;q<4;q++){
  auto &f=q<2?U[k+q]:V[k+(q-2)*W];
  int ty=type[k+(q==0?-1:q==1?1:q==2?-W:W)];
  if(f.w>0){f.s/=f.w;f.w=-1;}
  if(ty<0){f.s=q>1&&ty==-2?bv:0;f.w=-1;}
  f.old=f.s;
 }
 for(int it=0;it<19;it++)for(int k:wet){
  int l=type[k-1]>=0,rr=type[k+1]>=0,b=type[k-W]>=0,h=type[k+W]>=0;
  float div=U[k+1].s-U[k].s+V[k+W].s-V[k].s;
  float dp=1.55f*(div-max(0.f,mass[k]-5)*45)/max(1,l+rr+b+h);
  U[k].s+=dp*l;U[k+1].s-=dp*rr;V[k].s+=dp*b;V[k+W].s-=dp*h;
 }
 int count=0;
 for(auto &a:p){
  float x=a.x/D+42,y=a.y/D+2;
  // interpolate only projected faces
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
   int k=(int(y)+j)*W+int(x)+i;if(U[k].w>0)U[k].w=0;if(V[k].w>0)V[k].w=0;
  }
 }
 for(int k:wet){U[k].w=U[k+1].w=V[k].w=V[k+W].w=1;}
 for(auto &a:p){
  float x=a.x/D+42,y=a.y/D+2;
  splat(U,x,y-.5,a.u,false);splat(V,x-.5,y,a.v,false);
  a.x+=a.u*dt;a.y+=a.v*dt;
  float dx=a.x-x0,dy=a.y-by,d=sqrtf(dx*dx+dy*dy);
  if(d<r+1&&d>.001){dx/=d;dy/=d;a.x=x0+dx*(r+1);a.y=by+dy*(r+1);float q=min(0.f,a.u*dx+(a.v-bv)*dy);a.u-=dx*q;a.v-=dy*q;}
  a.y=clamp(a.y,1.5f,500.f);
  if(a.y<=1.5)a.v=0;
  float ll=-interp(L,a.y)+1,rr=interp(R,a.y)-1;
  if(a.x<ll||a.x>rr){a.x=clamp(a.x,ll,rr);a.u=0;}
  if(a.y>=197)count++;
  peak=max(peak,a.y-100);
 }

 // wet strip represented by linked surface markers with local velocity exchange
 for(int pass=0;pass<6;pass++) for(int l=1;l<(int)sheet.size();l++){
 int i=pass%2?sheet.size()-l:l;
 P&a=p[sheet[i-1]],&b=p[sheet[i]];
 float dx=b.x-a.x,dy=b.y-a.y,len=hypotf(dx,dy);
 if(len<.001)continue;
 dx/=len;dy/=len;
 float stretch=max(0.f,len-3.f);
 float q=(stretch>0?.35f:0.f)*((b.u-a.u)*dx+(b.v-a.v)*dy+.2f*stretch/dt);
 float du=q*dx+.065f*(b.u-a.u),dv=q*dy+.065f*(b.v-a.v);
 a.u+=du;a.v+=dv;b.u-=du;b.v-=dv;
 a.x+=.36f*stretch*dx;b.x-=.36f*stretch*dx;a.y+=.36f*stretch*dy;b.y-=.36f*stretch*dy;
 }
 for(auto &a:p)if(a.y>=197&&a.y<342){
 int z=int(a.y-197);
 for(int j=0;j<9;j++){
 float dx=a.x-(80+10*j);
 if(dx>=lo[z]&&dx<=hi[z])hit[j]=1;}}
 cnt=max(cnt,count);
 if(save){out.write((char*)&by,4);out.write((char*)p.data(),p.size()*sizeof(P));}
 }
 cout<<peak<<" "<<cnt;for(int v:hit)cout<<" "<<v;cout<<endl;
}
