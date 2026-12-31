// Invert the cumulative contour length in the centre of each packet.
// The inverse field gives the actual horizontal coordinate after drawing
// paper into the punch. Angles around the circular die remain material labels.
#include <cmath>
#include <algorithm>
using namespace std;
static inline float mix(float a,float b,float t){return a+(b-a)*t;}
static inline float height(const float *a,int n,int L,float x,float z){
    int i=min(n-2,max(0,int(x))),j=min(n-2,max(0,int(z)));
    x-=i;z-=j;
    const float *s=a+L*(i+n*j);
    return mix(mix(s[0],s[L],x),mix(s[L*n],s[L*(n+1)],x),z);
}
extern "C" void project(const float *base,float *shortening,int count,int n,int levels,float pitch,float offset,int bar){
    float center=(n-1)*.5f;float origin=center+offset/pitch;
    int size=n*n*levels;
    for(int t=0;t<count;t++)for(int z=0;z<n;z++)for(int x=0;x<n;x++){
        float z0=bar?float(z):center;
        float du=x-origin,dv=z-z0,r=sqrt(du*du+dv*dv);
        int m=max(1,int(ceil(r*pitch/.862f)));
        float h=pitch*r/m;
        int p=size*t+levels*(z*n+x);
        for(int l=0;l<levels;l++){
            if(!l||h<.00001f){shortening[p+l]=0.f;continue;}
            const float *a=base+size*t+l;
            float prev=height(a,n,levels,origin,z0);
            float total=0.f,position=m;
            for(int j=1;j<=m;j++){
                float k=float(j)/m;
                float val=height(a,n,levels,origin+du*k,z0+dv*k);
                float e=val-prev;
                float dl=sqrt(h*h+e*e);
                if(total+dl>=r*pitch){
                    position=(j-1)+(r*pitch-total)/dl;
                    break;
                }
                prev=val;total+=dl;
            }
            shortening[p+l]=max(0.f,1.f-position/m);
        }
    }
}
