// Optical mass field, independent of the surface triangulation. Coefficients
// are deposited in linear absorption space. The output stores depth per
// unit distance and a separate scalar scattering density.
#define EX extern "C" __attribute__((visibility("default")))
using V=float __attribute__((vector_size(16)));
using B=unsigned char __attribute__((vector_size(4)));
using U=unsigned __attribute__((vector_size(16)));
constexpr int maxN=60000,maxV=570000;
static V source[maxN],color[maxN],volume[maxV];
static B bytes[maxV];
EX void* sites(){return source;}
EX void* absorb(){return color;}
EX void* data(){return bytes;}
static inline int up(float a){return (int)__builtin_ceilf(a);}
static inline int dn(float a){return (int)__builtin_floorf(a);}
static inline int max(int a,int b){return a>b?a:b;}
static inline int min(int a,int b){return a<b?a:b;}
EX int draw(int n,int nx,int ny,int nz,float dx,float oy,float gain){
  int size=nx*ny*nz;
  if(size>maxV||n>maxN)return -1;
  for(int i=0;i<size;i++)volume[i]=V{};
  float m=1.f/dx;
  for(int j=0;j<n;j++){
    V p=source[j]*m;
    float x=p[0]+(nx-1)*.5f,y=p[1]-oy*m-.5f,z=p[2]+(nz-1)*.5f,r=p[3];
    if(r<.1f)continue;
    float d=1/(r*r);
    int x0=max(0,up(x-r)),x1=min(nx-1,dn(x+r));
    int y0=max(0,up(y-r)),y1=min(ny-1,dn(y+r));
    int z0=max(0,up(z-r)),z1=min(nz-1,dn(z+r));
    V dye=color[j];
    for(int k=z0;k<=z1;k++)for(int h=y0;h<=y1;h++){
      float o=1.f-((k-z)*(k-z)+(h-y)*(h-y))*d;
      if(o<=0.f)continue;
      int base=(k*ny+h)*nx;
      for(int l=x0;l<=x1;l++){
        float q=o-(l-x)*(l-x)*d;
        if(q>0.f)volume[base+l]+=dye*(q*q);
      }
    }
  }
  for(int i=0;i<size;i++){
    V t=volume[i];
    if(t[3]<=.0001f){bytes[i]=B{};continue;}
    float w=t[3]*gain;
    w=(w>1.f?1.f:w)*254.99f/t[3];
    bytes[i]=__builtin_convertvector(__builtin_convertvector(t*w,U),B);
  }
  return 1;
}
