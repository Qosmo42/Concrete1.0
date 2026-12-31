#pragma once
// A swept elliptical wax cylinder with exposed break planes. The paper
// solver and the player must agree on the same contact surface in mm.
namespace tint {
using F=float;
using V=F __attribute__((ext_vector_type(4)));
using U=unsigned;
constexpr U bodies=512;
constexpr F pi=3.14159265358979f;
inline F min(F a,F b){return a<b?a:b;}
inline F max(F a,F b){return a>b?a:b;}
inline F sat(F x){return min(1.f,max(0.f,x));}
inline F abs(F x){return __builtin_fabsf(x);}
inline F root(F x){return __builtin_sqrtf(x);}
inline F mix(F a,F b,F t){return a+t*(b-a);}
inline F ease(F x){F a=sat(x);return a*a*(3.f-2.f*a);}
inline F step(F a,F b,F x){return ease((x-a)/(b-a));}
inline F sq(F x){return x*x;}
inline F sn(F x){
    x=x/(2.f*pi)+.5f;x=(x-__builtin_floorf(x)-.5f)*(2.f*pi);
    if(x>pi*.5f)x=pi-x;
    if(x< -pi*.5f)x=-pi-x;
    F u=x*x;
    return x*(1.f+u*(-.1666666666667f+u*(.00833333333f+u*(-.00019841269f+u*(.00000275573f-u*.0000000250521f)))));
}
inline F cs(F x){return sn(x+pi*.5f);}
inline V read(const F* p){return {p[0],p[1],p[2],0};}
inline void put(F* p,V w){p[0]=w.x;p[1]=w.y;p[2]=w.z;}
inline V cross(V a,V b){return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x,0};}
inline F dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}
inline F mag(V v){return root(dot(v,v)+1.e-24f);}
inline V norm(V v){return v/mag(v);}
inline V limit(V v,F r){return dot(v,v)>r*r?norm(v)*r:v;}

struct Slice{
    F lo,hi,r,len,spin,tag,prior,next,cut,tear,angle,facet,color,cu,cv,alert;
    inline F center()const{return (lo+hi)*.5f;}
    inline F radius(F s)const{return mix(r,1.13f,sat((s-len+10.3f)/10.3f));}
};
static Slice cell[bodies];
// drive has columns of the material affine map, with translation last.
struct Drive{F x[3],y[3],z[3],c[3],wear,t,live,reserved;};
static Drive drive[bodies];
struct Pose {V X,Y,Z,C,Q,T,W; F yield,crush;};
static Pose pose[bodies];
inline void prepare(U count){
    for(U j=0;j<count;j++){
        auto& o=drive[j];auto& p=pose[j];
        p.X=read(o.x);p.Y=read(o.y);p.Z=read(o.z);p.C=read(o.c);
        // The orthogonal part of the radial polar decomposition.
        p.T=norm(p.Y);
        p.Q=norm(p.X+cross(p.T,p.Z));
        p.W=cross(p.Q,p.T);
        p.yield=step(.019f,.692f,o.wear);
        p.crush=step(.09f,.76f,1.f-mag(p.Y));
    }
}
struct Section {
    V X,Y,Z,C;
    F soft,distort;
};
inline Section sample(int j,F y){
    auto& p=pose[j];auto& b=cell[j];
    F mean=b.center();
    F r=mix(b.radius(y),b.radius(mean),p.crush);
    return {p.X*r,p.Y,p.Z*r,p.C+p.Y*(y-mean),p.yield,p.crush};
}
// Interpolate the actual radii after yielding, and the undeformed
// taper while still unloaded. Interpolating stretches alone imprints
// a false waist at each interval on a heavily upset cone.
inline Section ring(int j,F y,F s,bool paper=false){
    Section a=sample(j,y);
    const auto& b=cell[j];
    int k=s<.5f?int(b.prior):int(b.next);
    if(k<0)return a;
    int edge=j<k?j:k;
    F breakAt=paper?cell[edge].tear:cell[edge].cut;
    F join=1.f-step(breakAt-.0029f,breakAt+.00005f,drive[j].t);
    if(join<.00001f)return a;
    F w=abs(s-.5f),axial=join*2.f*w*w;
    auto n=sample(k,y);
    F radial=join*mix(2.f*w*w,w,max(a.distort,n.distort));
    a.C+=(n.C-a.C)*axial;a.Y+=(n.Y-a.Y)*axial;
    a.X+=(n.X-a.X)*radial;a.Z+=(n.Z-a.Z)*radial;
    a.soft+=radial*(n.soft-a.soft);a.distort+=radial*(n.distort-a.distort);
    return a;
}
// Moderate volume-preserving lobes in the plane of local shear. The
// same chart follows embedded print and torn exposed edges.
inline F lobes(int j,F phi,F y,const Section& s){
    F i=cell[j].tag;
    F crease=.051f*sn(2.f*phi+i+.085f*y)+.039f*sn(3.f*phi-2.f*i+.063f*y);
    F fold=.037f*sn(5.f*phi+i+.041f*y)+.021f*sn(9.f*phi-2.16f*i+.346f*y);
    F finer=.019f*sn(13.f*phi+.47f*y+3.61f*i)+.016f*sn(17.f*phi+i-.071f*y);
    return 1.f+(s.soft*.61f+s.distort*.73f)*(crease+fold+finer)-.005f*s.soft;
}
inline V contact(V v,F gap,F die,F floor=.002f){
    F r2=v.x*v.x+v.z*v.z;
    if(v.y<floor&&r2<193.f*193.f)v.y=floor;
    if(v.y>gap-.002f&&r2<die*die){
        F r=root(r2);
        // Same continuous transition between sidewall and platen as
        // the softer wax. A hard nearest-face switch leaves a diagonal
        // across the lip when adjacent samples choose opposite faces.
        F inset=die-r,over=v.y-gap+.002f;
        F depth=min(inset,over);
        F t=sat(1.f-abs(inset-over)/(.84f+depth*1.41f));
        F shear=depth*ease(t);
        if(over<=inset||r<.00001f){
            F w=1.f+(shear+.008f*t)/max(r,.00001f);
            v.x*=w;v.z*=w;v.y=gap-.004f-.008f*t;
        }else{
            F w=(die+.012f)/r;v.x*=w;v.z*=w;v.y-=shear;
        }
    }
    return v;
}
inline V fromLocal(U j,V v){
    auto& p=pose[j];return p.Q*v.x+p.T*v.y+p.W*v.z;
}
inline V toLocal(U j,V v){
    auto& p=pose[j];return {dot(p.Q,v),dot(p.T,v),dot(p.W,v),0};
}
}

namespace tint {
constexpr F seam=.039f;
struct Node {
    F j,h,phi,rip,edge,dir,unroll,over;
};
struct Surface{V rest,normal;F peel,time,score;};
inline F irregular(F phi,int i){
    const F a=phi-cell[i].angle,j=F(i);
    return sn(2.f*a+j)*.587f+sn(a)*.532f+.369f*sn(a*4.f-1.73f*j)+
           .159f*sn(a*8.f+3.118f*j)+.123f*sn(15.f*a+j)+.067f*sn(24.f*a-j);
}
inline Surface coating(const Node& p){
    int j=int(p.j),k=int(p.edge);
    const auto& g=cell[j];
    F phi=p.phi;
    F s=sat((p.h-g.lo)/(g.hi-g.lo));
    auto frame=ring(j,p.h,s);
    V radial=frame.X*sn(phi)+frame.Z*cs(phi);
    V u=frame.X*cs(phi)-frame.Z*sn(phi);
    V N=norm(cross(u,frame.Y));
    F rip=0,when=100.f,drag=0;
    if(k>=0){
        auto& edge=cell[k];when=edge.tear;
        F angle=phi-edge.angle;
        F side=cs(angle);
        when=mix(edge.cut,edge.tear,.67f+.283f*side);
        F lifted=step(edge.cut-.009f,when+.008f,drive[j].t);
        F lobe=sn(angle*3.0f+edge.tag);
        F wave=irregular(phi,k);
        rip=p.rip*(.42f+.58f*lifted)*(.812f*wave-.187f*p.dir*lifted);
        drag=lifted*p.rip*(.64f+.173f*side+.16f*lobe);
    }
    F overlap=.059f*step(.947f,.991f,p.unroll);
    F edge=.017f*sn(phi*7.1f+.29f*p.h+g.tag)+.012f*sn(phi*12.53f-.611f*p.h);
    V skin=frame.C+radial*lobes(j,phi,p.h,frame)+frame.Y*rip;
    return {skin+N*(.119f+overlap+edge),N,drag,when,frame.soft};
}
}
