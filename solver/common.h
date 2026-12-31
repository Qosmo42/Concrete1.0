#pragma once
// Freestanding, deterministic, local WASM physics. Distances in mm, time
// in seconds, masses in g. One g·mm/s² = 10⁻⁶ N.
#define API extern "C" __attribute__((visibility("default")))
using U32=unsigned;
constexpr float gravity=9810.f;
constexpr float pi=3.14159265358979f;
inline float absf(float x){return __builtin_fabsf(x);}
inline float sqr(float a){return a*a;}
inline float root(float a){return __builtin_sqrtf(a);}
template<class T> inline T min(T a,T b){return a<b?a:b;}
template<class T> inline T max(T a,T b){return a>b?a:b;}
inline float sat(float x){return max(0.f,min(1.f,x));}
inline float clip(float x,float a,float b){return max(a,min(x,b));}
inline float smooth(float a,float b,float t){float q=sat((t-a)/(b-a));return q*q*(3.f-2.f*q);}
inline float mix(float a,float b,float t){return a+(b-a)*t;}
struct V{
    float x,y,z;
    inline V operator+(V b)const{return {x+b.x,y+b.y,z+b.z};}
    inline V operator-(V b)const{return {x-b.x,y-b.y,z-b.z};}
    inline V operator-()const{return {-x,-y,-z};}
    inline V operator*(float s)const{return {x*s,y*s,z*s};}
    inline V operator/(float s)const{return *this*(1.f/s);}
    inline void operator+=(V b){x+=b.x;y+=b.y;z+=b.z;}
    inline void operator-=(V b){x-=b.x;y-=b.y;z-=b.z;}
    inline void operator*=(float s){x*=s;y*=s;z*=s;}
    inline float dot(V b)const{return x*b.x+y*b.y+z*b.z;}
    inline float mag2()const{return dot(*this);}
    inline float mag()const{return root(mag2());}
    inline V normalized()const{return *this*(1.f/root(mag2()+1.e-17f));}
    inline V cross(V b)const{return {y*b.z-z*b.y,z*b.x-x*b.z,x*b.y-y*b.x};}
    inline V limited(float speed)const{return mag2()>sqr(speed)?normalized()*speed:*this;}
};
constexpr V Y{0,1,0};
inline V mix(V a,V b,float t){return a+(b-a)*t;}
inline float sqXZ(V v){return v.x*v.x+v.z*v.z;}

constexpr int maxShell=4;
constexpr int maxTriangles=6400, maxCorners=3*maxTriangles,maxBonds=maxCorners/2;
constexpr int maxFluid=21000;
constexpr int maxContact=2400;
constexpr int maxEvent=1600;
static int nBody,nTri,nCorner,nBond,nFree,nFluid,nContact,nEvent;
static float dt,wallTime;
static float gap;
static int nSub;
static V facesOut[maxCorners],fluidOut[maxFluid];
static float breakOut[maxBonds];
static V trace[maxContact];
struct Event{float kind,who,x,y,z,energy,speed,mass,when;};
static Event events[maxEvent];
static int frame;
inline void emit(int kind,int who,V p,float energy=0,float speed=0,float mass=0){
    if(nEvent<maxEvent)events[nEvent++]={float(kind),float(who),p.x,p.y,p.z,energy,speed,mass,wallTime};
}
inline void recordContact(V p,float newtons){
    if(nContact<maxContact&&newtons>1.e-7f)trace[nContact++]={p.x,p.z,newtons};
}
static U32 state;
inline float rand01(){
    state^=state<<13;state^=state>>17;state^=state<<5;
    return (state>>8)*(1.f/16777216.f);
}
inline int nextCorner(int o){return o%3==2?o-2:o+1;}
inline int prevCorner(int o){return o%3==0?o+2:o-1;}

// Local coordinates of the point on a triangle nearest to p.
inline V barycentrics(V p,V a,V b,V c){
    V ab=b-a,ac=c-a,ap=p-a;
    float d1=ab.dot(ap),d2=ac.dot(ap);
    if(d1<=0&&d2<=0)return {1,0,0};
    V bp=p-b;
    float d3=ab.dot(bp),d4=ac.dot(bp);
    if(d3>=0&&d4<=d3)return {0,1,0};
    float vc=d1*d4-d3*d2;
    if(vc<=0&&d1>=0&&d3<=0){float v=d1/(d1-d3+1.e-14f);return {1-v,v,0};}
    V cp=p-c;
    float d5=ab.dot(cp),d6=ac.dot(cp);
    if(d6>=0&&d5<=d6)return {0,0,1};
    float vb=d5*d2-d1*d6;
    if(vb<=0&&d2>=0&&d6<=0){float w=d2/(d2-d6+1.e-14f);return {1-w,0,w};}
    float va=d3*d6-d5*d4;
    if(va<=0&&d4>=d3&&d5>=d6){
        float w=(d4-d3)/((d4-d3)+(d5-d6)+1.e-14f);return {0,1-w,w};
    }
    float denom=1.f/(va+vb+vc+1.e-14f);
    float v=vb*denom,w=vc*denom;return {1-v-w,v,w};
}
