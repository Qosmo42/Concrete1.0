// Paper radii are material coordinates. A first field maps the rest radius
// onto the folded sheet. The second field gives heights at *spatial*
// coordinates so layers sliding toward the punch do not reorder.
#define PUBLIC extern "C" __attribute__((visibility("default")))
#include "recover.h"
using F=float;
using V=F __attribute__((ext_vector_type(4)));
using U=unsigned short;
constexpr int GRID=211200,C=524288;
static int g,L,levels,side,plane,bar,nverts,nfaces;
static F scale,shift,radius,fillet,h0;
static U src[4][GRID];
static F H[GRID],R[GRID],stock[6*C],p[3*C],n[3*C],compression[2*C];
static unsigned ix[6*C];
static inline F min(F a,F b){return a<b?a:b;}
static inline F max(F a,F b){return a>b?a:b;}
static inline F sat(F a){return min(1.f,max(0.f,a));}
static inline F smooth(F a){a=sat(a);return a*a*(3.f-2.f*a);}
static inline F root(F a){return __builtin_sqrtf(a);}
static inline F abs(F a){return __builtin_fabsf(a);}
static inline V xyz(F *a){return {a[0],a[1],a[2],0.f};}
static inline void write(F *a,V v){a[0]=v.x;a[1]=v.y;a[2]=v.z;}
static inline V cross(V a,V b){return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x,0.f};}
static inline V unit(V a){F q=a.x*a.x+a.y*a.y+a.z*a.z;return q>1.e-23f?a/root(q):V{0,1,0,0};}
static inline F blend(F a,F b,F t){return a+(b-a)*t;}
PUBLIC void* slot(int k){
  switch(k){
    case 4:return stock;case 5:return ix;case 6:return p;case 7:return n;case 8:return compression;
    default:return src[k];
  }
}
PUBLIC int init(int G,int count,F width,F cx,F roll,F edge,int straight,F high,int vertices,int faces){
    g=G;levels=count;L=count-1;side=g*levels;plane=g*side;
    scale=(g-1)/width;shift=cx;radius=roll;fillet=edge;bar=straight;h0=high/L;
    nverts=vertices;nfaces=faces;
    return plane<=GRID&&nverts<=C&&faces<=2*C;
}
struct Spline{
    int lo,mid,hi;
    F a,b,c;
    Spline(F coord,int stride){
        F x=min(F(g-1),max(0.f,(g-1)*.5f+coord*scale));
        int k=int(x+.5f);
        mid=k*stride;lo=mid-(k>0?stride:0);hi=mid+(k<g-1?stride:0);
        F v=x-k;
        a=.5f*(.5f-v)*(.5f-v);
        c=.5f*(.5f+v)*(.5f+v);
        b=1.f-a-c;
    }
    inline F eval(const F *row)const{return a*row[lo]+b*row[mid]+c*row[hi];}
};
struct Query{
    Spline u,v;
    Query(F x,F z):u(x,levels),v(z,side){}
    inline F at(const F*row)const{return v.a*u.eval(row+v.lo)+v.b*u.eval(row+v.mid)+v.c*u.eval(row+v.hi);}
};
static inline F profile(F x,F z,F gap){
    F d=(x-shift)*(x-shift)+(bar?0.f:z*z);
    if(d>=radius*radius)return 1.e5f;
    F e=max(0.f,root(d)-(radius-fillet));
    return gap+fillet-root(max(.0f,fillet*fillet-e*e));
}
static inline void move(int i,F gap){
    const F *q=stock+i*6;
    F x=q[0],z=q[1],th=q[2],pleat=q[3],rib=q[4];
    int k=int(min(th,L-.00001f));
    F mix=th-k;
    Query before(x,z);
    F pull=blend(before.at(R+k),before.at(R+k+1),mix);
    F tx=(x-shift)*(1.f-pull),tz=bar?z:z*(1.f-pull);
    F xx=shift+tx,zz=tz;
    Query bent(xx,zz);
    F bottom=bent.at(H+k),top=bent.at(H+k+1);
    F level=blend(bottom,top,mix);
    F bound=profile(xx,zz,gap);
    F cap=1.f;
    if(bound<1.e4f){
        F skin=bent.at(H+L);
        cap=min(1.f,bound/max(.01f,skin));
        level*=cap;
    }
    // Circumferential excess material on the rim forms radial pleats.
    // Constrain their amplitude to zero under the rounded tool face.
    F r=bar?abs(tx):root(tx*tx+tz*tz);
    F outside=smooth((r-radius+.003f)*.273f);
    F bending=smooth(pull*3.21f)*outside;
    F a=bending*(bar?.141f:1.f);
    F open=min(1.f,level*.47f);
    F wrinkle=a*(.66f+.69f*pleat+.38f*rib);
    F strain=max(.07f,(top-bottom)*cap/h0);
    if(!bar){
        F rate=wrinkle*(1.27f/max(r,1.f));
        xx+=tx*rate;zz+=tz*rate;
    }
    F loft=outside*(bar?.896f:1.f)*sat(strain*1.43f);
    level+=open*(a*(.971f*pleat-.58f*rib)+loft*q[5]*(.56f+.554f*bending));
    F ceiling=profile(xx,zz,gap);
    level=min(ceiling-(bar?.027f:.011f),max(.003f,level));
    // Account for the sagitta between neighbouring samples around the
    // convex fillet. Offset along the true normal rather than ambiguously
    // choosing an up direction where the profile becomes vertical.
    F u=xx-shift,ax=bar?abs(u):root(u*u+zz*zz);
    if(ax>radius-fillet&&ax<radius+.43f&&level>gap-.25f){
        F dx=ax-(radius-fillet),dy=max(0.f,gap+fillet-level);
        F length=root(dx*dx+dy*dy);
        F speed=sat(dx/fillet);
        F clearance=(bar?.196f:.141f)*smooth(speed*1.5f);
        F projection=max(0.f,fillet+clearance-length)/max(.01f,length);
        xx+=u*dx*projection/ax;
        if(!bar)zz+=zz*dx*projection/ax;
        level-=dy*projection;
    }
    p[3*i]=xx;p[3*i+1]=level;p[3*i+2]=zz;
    compression[2*i]=strain;
    compression[2*i+1]=pull;
    n[3*i]=n[3*i+1]=n[3*i+2]=0.f;
}
PUBLIC void frame(F w,F gap,int releasing){
    for(int i=0;i<plane;i++){
        H[i]=blend(F(src[0][i]),F(src[1][i]),w)*(1.f/441);
        R[i]=blend(F(src[2][i]),F(src[3][i]),w)*(1.f/64262);
    }
    if(releasing){
        const F *dh=unloading::units[0].delta,*dr=unloading::units[1].delta;
        for(int j=0;j<plane;j+=levels){
            H[j]=0;
            R[j]=sat(R[j]+dr[j]*(1.f/64262));
            for(int i=j+1;i<j+levels;i++){
                H[i]=max(H[i-1]+.175f,H[i]+dh[i]*(1.f/441));
                R[i]=sat(R[i]+dr[i]*(1.f/64262));
            }
        }
    }
    for(int i=0;i<nverts;i++)move(i,gap);
    for(int i=0;i<nfaces;i++){
        int ia=3*ix[3*i],ib=3*ix[3*i+1],ic=3*ix[3*i+2];
        V a=xyz(p+ia),b=xyz(p+ib),c=xyz(p+ic);
        V d=cross(b-a,c-a);
        write(n+ia,xyz(n+ia)+d);write(n+ib,xyz(n+ib)+d);write(n+ic,xyz(n+ic)+d);
    }
    for(int i=0;i<nverts;i++)write(n+3*i,unit(xyz(n+3*i)));
}
