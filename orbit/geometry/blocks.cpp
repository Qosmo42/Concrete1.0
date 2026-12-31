// Rendering of the complete split shells. An architectural part has two
// physical frames. A matching material chart spans both halves until the
// cohesive section has torn. Units mm. One vertex stream for all passes.
#define PUBLIC extern "C" __attribute__((visibility("default")))
using F=float;
using V=F __attribute__((ext_vector_type(4)));
using U=unsigned;
constexpr U C=746496,B=100;
constexpr F H=9.6f,stud=1.73f,pi=3.14159265f;
static inline F min(F a,F b){return a<b?a:b;}
static inline F max(F a,F b){return a>b?a:b;}
static inline F sat(F x){return min(1.f,max(0.f,x));}
static inline F abs(F x){return __builtin_fabsf(x);}
static inline F root(F x){return __builtin_sqrtf(x);}
static inline F mix(F a,F b,F t){return a+t*(b-a);}
static inline F ease(F a){a=sat(a);return a*a*(3.f-2.f*a);}
static inline F step(F a,F b,F x){return ease((x-a)/(b-a));}
static inline F sq(F v){return v*v;}
static inline F sn(F x){
    x=x/(2.f*pi)+.5f;
    x=(x-__builtin_floorf(x)-.5f)*(2.f*pi);
    if(x>pi*.5f)x=pi-x;
    if(x< -pi*.5f)x=-pi-x;
    F u=x*x;
    return x*(1.f+u*(-.1666666666667f+u*(.00833333333f+u*(-.00019841269f+u*(.00000275573f-u*.0000000250521f)))));
}
static inline V read(F* p){return {p[0],p[1],p[2],0};}
static inline void put(F* p,V w){p[0]=w.x;p[1]=w.y;p[2]=w.z;}
static inline V cross(V a,V b){return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x,0};}
static inline F dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}
static inline V norm(V v){return v/root(dot(v,v)+1.e-24f);}
struct Chart{
    V x,buckle,shortening,cap,flange,rim;
};
struct Half{
    U base,count,start,n;
};
struct Frame{
    V X,Y,Z,c;
    F wall,crush,d,cap,damage,open,live,breakout;
    inline V rotate(V p)const{return X*p.x+Y*p.y+Z*p.z;}
};
static Half info[B];
static U ix[6*C];
static Chart ref[C];
static V sum[C];
static V rest[C];
static F pos[3*C],nor[3*C],wear[2*C];
static F drive[16*B];
static Frame bone[B];
static F die,slope,nose,cosine;
PUBLIC void taper(F t,F r){
    slope=t;nose=r;cosine=1.f/root(1.f+t*t);
}
static U pieces;
static inline Frame resolve(F* x,F cx);
#include "packing.hpp"
PUBLIC void* slot(int k){
    switch(k){
        case 1:return ix;
        case 2:return pos;
        case 3:return nor;
        case 4:return wear;
        case 5:return field;
        case 6:return anchor;
        case 7:return shade;
        default:return drive;
    }
}
PUBLIC int init(U count,U indices,U halves,F r){
    pieces=halves;die=r;
    return count<=C&&indices<=6*C&&halves<=B;
}
static Chart modes(V x,F phi,F fx,F fz,F bz,int sector){
    F y=x.y;
    F h=sat(y/8.45f);
    F q=max(0.f,4.f*h*(1.f-h));
    F xout=step(8.6f,14.56f,abs(x.x)),zout=step(2.35f,6.584f,abs(x.z));
    F nx=x.x/15.895f,nz=x.z/7.895f;
    F side=mix(.72f,x.z>0.f?fz:bz,step(1.46f,4.56f,abs(x.x)));
    F w1=sn(x.x*.319f+phi+.93f*nz);
    F w2=sn(x.z*.443f-1.153f*phi+x.x*.257f);
    F w3=sn(.717f*x.x-.264f*x.z+phi*.82f);
    F w4=sn(.144f*x.x+.128f*x.z-phi*.473f);
    // Depending on the direction of the load a ligament can bow into
    // the core, hinge outwards, or slide over an adjacent rib. One or
    // two hinge lines per panel. Keep the large planar facets intact.
    bool end=sector==2;
    F span=end?x.z/6.f:(abs(x.x)-8.f)/8.f;
    F phase=phi+(end?2.619f:x.z>0.f?.379f:4.112f)+(x.x>0.f?2.992f:0.f);
    F A=sn(phase*3.14158f+.77f),B=sn(phase*2.213f+.895f),C=sn(phase*1.3121f);
    F F1=sn(phi+1.61f*w2+.819f*nx);
    F kink=.516f+.099f*w1+.088f*w3+.076f*w2;
    F t=(h<kink?h/kink:(1.f-h)/(1.f-kink));
    F d1=step(.0f,.12f,t);
    F sharp=(t*.96f+.04f*sn(pi*t))*d1;
    F tilt=(w2*.106f+w1*.062f-.041f*w3)*q;
    F length=.717f+.364f*w4;
    F sideMarch=(.461f+.448f*F1+.29f*w3);
    F foldX=sharp*length*nx*xout*(.325f+.549f*w1)*(.79f+.32f*fx);
    F foldZ=sharp*length*nz*zout*sideMarch*(.934f+.413f*side);
    F seam=.5f*(1.f-step(1.48f,4.87f,abs(x.x)));
    F local=h+q*(.047f*w4+.062f*w1);
    F blanch=(step(.639f,.996f,t)*.717f+.189f*q)*(.572f+.433f*abs(w1));
    F spreadX=nx*(.051f*xout+(.046f*w2+.019f*w3)*q);
    F spreadZ=nz*(.044f*zout+(.049f*w3+.031f*w1)*q)+.012f*h*w1;
    // Crack panels are complete separately meshed pieces in the same
    // mould coordinates. The displacement is continuous up to yield.
    V shift={0,0,0,0};
    F damage=sn(phase*1.1731f+.839f*sector+phi*.71f);
    if(sector&&damage>.037f){
        bool lip=sector==2;
        F normal=lip?(x.x<0?-1.f:1.f):sector==3?1.f:-1.f;
        F out=lip?fx:side;
        F hinge=.421f+.136f*A+.129f*B*span;
        F a=abs(h-hinge);
        F peak=max(0.f,1.f-(root(a*a+.0012f)-.03464f)/(h>hinge?1.f-hinge:hinge));
        F line=.151f*q+.852f*peak;
        F release=1.f-step(.03f,.981f,h);
        F sign=B<-.46f?-1.f:1.f;
        F bend=sign*(1.473f+.673f*A)*line;
        F slide=(1.917f+.672f*A)*release*(.934f+.33f*span*B);
        F open=step(-.16f,.417f,C);
        F shape=mix(bend,slide+.491f*line,open);
        F curl=(.411f+.147f*C)*release*span;
        F deflection=normal*(shape+curl)*(.513f+.535f*out);
        F across=(.69f*B+.445f*C*span)*release+.178f*A*line;
        F offset=(.156f+.102f*B+(.14f+.109f*C)*span)*release+.038f*q*B;
        F mask=(1.f-step(.534f,.803f,h))*(.74f+.38f*damage);
        shift={mask*((lip?deflection:across)-foldX),
               mask*(offset-tilt),mask*((lip?across:deflection)-foldZ),
               mask*(.71f+.26f*(1.f-h))};
    }
    Chart r;
    r.x=x;r.x.w=seam;r.flange=shift;
    r.buckle={foldX+.057f*q*w3,tilt,foldZ+.081f*q*w1,blanch};
    r.shortening={spreadX,.5f-local,spreadZ,sector?1.f:0.f};
    F d=sat((y-H)/stud);
    F cx=(__builtin_floorf(x.x*.125f)+.5f)*8.f,cz=x.z>0.f?4.f:-4.f;
    F dx=x.x-cx,dz=x.z-cz;
    F u=sn(phi+cx*.9161f+cz*.6152f),v=sn(phi*.8211f+cx*.7194f-.417f*cz);
    F barrel=d*(1.f-d);
    F head=sat((y-H+.19f)/.35f)*(1.f-step(5.91f,9.47f,dx*dx+dz*dz));
    F spread=.047f*head+.329f*barrel+.042f*d;
    r.cap={dx*spread+.128f*d*u,-d,dz*spread+.173f*d*v,
           sat((.63f*head+barrel*1.27f)*(.874f+.172f*u))};
    // Once the cavities collapse the exposed sidewalls have no more
    // room to shorten axially. Their lower hinge turns out of the stack.
    // Intact adjacent courses limit this mode to the actual free edges.
    F endFree=xout*fx;
    F sideFree=zout*(x.z>0.f?fz:bz);
    F loose=max(endFree,sideFree);
    F axial=.123f*w1+.083f*w2+.24f*B;
    F fraction=step(.07f,.57f,.64f+axial-h);
    F tongue=sector?step(.14f,.91f,.66f+.46f*B+.41f*w1+.31f*C):.0f;
    F bend=q*(.28f+.37f*w2+.54f*w3);
    F roll=.337f*blanch+.83f*tongue+.147f*h;
    F outward=loose*(.47f*bend+(.25f+.39f*A+.61f*tongue)*(fraction+.174f*q));
    F tip=loose*(.817f*tongue+.231f*B)*fraction;
    F branch=sn(phase*.311f+1.679f);
    F buckled=(1.74f*tip+.283f*loose*q+.123f)*(.723f*branch+.292f*w3+.214f*span);
    F ex=nx*endFree,ez=nz*sideFree;
    F crawl=tip*(.627f*A+.274f*w1);
    r.rim={1.773f*ex*outward+ez*crawl+.116f*loose*w2,
           buckled+.292f*loose*bend+.086f*w4,
           1.773f*ez*outward-ex*crawl+.098f*loose*w1,
           loose*(.361f*q+.71f*tip+.278f*roll)};
    return r;
}
PUBLIC void prepare(U id,U begin,U vertices,U start,U faces,F phi,F fx,F fz,F bz){
    info[id]={begin,vertices,start,faces};
    for(U i=begin;i<begin+vertices;i++){
        ref[i]=modes(read(pos+3*i),phi,fx,fz,bz,int(wear[2*i])>>6);
        rest[i]=read(nor+3*i);
    }
}
static inline Frame resolve(F* x,F cx){
    F u=x[3],v=x[4],w=x[5],a=x[6];
    Frame b;
    b.X={1.f-2.f*(v*v+w*w),2.f*(u*v+w*a),2.f*(u*w-v*a),0.f};
    b.Y={2.f*(u*v-w*a),1.f-2.f*(u*u+w*w),2.f*(v*w+u*a),0.f};
    b.Z={2.f*(u*w+v*a),2.f*(v*w-u*a),1.f-2.f*(u*u+v*v),0.f};
    b.c=read(x)-cx*b.X;
    b.d=x[7];b.cap=x[8];b.damage=x[11];b.live=x[12];
    b.wall=root(.629f*x[7])*step(.073f,.501f,x[7]);
    b.crush=step(.087f,4.464f,x[9]+.17f*(x[7]-x[9]));
    b.breakout=step(.171f,2.786f,x[9])*b.wall;
    b.open=step(.217f,.995f,x[11]);
    return b;
}
static inline V apply(V q,const Frame& b,const Chart& r){
    q.y-=.5f*H;
    V loc=q+r.buckle*b.wall+r.shortening*b.d+r.cap*b.cap+r.flange*b.breakout;
    return b.c+b.rotate(loc);
}

static inline V support(V v,F gap){
    if(v.y>gap||v.y<0.f){
        F r2=v.x*v.x+v.z*v.z;
        F R=v.y<0.f?194.98f:die;
        if(r2<sq(R)){
            F deep=v.y<0.f?-v.y:v.y-gap;
            if(v.y>gap&&slope>0.f){
                // Same three half-spaces as clutch/taper.hpp. Project
                // to the nearest active one only on the dynamic skin.
                F r=root(r2),d=cosine*(deep-slope*(r-nose));
                if(d<=0.f)return v;
                if(d<deep&&d<R-r&&r>.0001f){
                    F dy=(d+.00021f)*cosine;
                    F scale=1.f+slope*dy/r;
                    v.x*=scale;v.z*=scale;v.y-=dy;
                    return v;
                }
            }
            if(r2<sq(max(0.f,R-deep))||r2<.00001f)v.y=v.y<0.f?.0001f:gap-.0001f;
            else{
                F c=(R+.0001f)/root(r2);
                v.x*=c;v.z*=c;
            }
        }
    }
    return v;
}
static inline void solve(U half,F gap){
    const auto& b=bone[half];
    const auto& j=bone[half^1];
    const auto& l=info[half];
    const U end=l.base+l.count;
    if(b.live<.5f){
        for(U i=l.base;i<end;i++){
            put(pos+3*i,V{0,-186,0,0});put(nor+3*i,V{0,1,0,0});
            wear[2*i]=wear[2*i+1]=0.f;
        }
        return;
    }
    // A broken socket can leave the wall before any of its webs yield.
    // Its fracture faces are real geometry. Once free, carry the entire
    // half in its own rigid frame. Resolve small contact-hull errors with
    // a common translation, never by shaving vertices off at the table.
    // Elastic solver noise below 15 microns leaves no permanent imprint.
    if(drive[16*half+13]<0.f && b.open>.9999f && b.d<.015f && b.cap<.015f){
        F lo=-1.e7f,hi=1.e7f;
        for(U i=l.base;i<end;i++){
            V q=ref[i].x;
            q.y-=.5f*H;
            V p=b.c+b.rotate(q);
            F rr=p.x*p.x+p.z*p.z;
            if(rr<sq(194.98f))lo=max(lo,.0001f-p.y);
            if(rr<sq(die))hi=min(hi,gap-.0001f-p.y);
            put(pos+3*i,p);
            put(nor+3*i,b.rotate(rest[i]));
            wear[i*2]=ref[i].x.w*.44f;
            wear[i*2+1]=b.open;
        }
        // A piece that is actually trapped under the face re-enters
        // the contact calculation below. Outside pieces keep their shape.
        if(lo<=hi){
            F dy=min(hi,max(0.f,lo));
            if(dy!=0.f)for(U i=l.base;i<end;i++)pos[3*i+1]+=dy;
            return;
        }
    }
    Packing dense(half,b);
    F ground=1.e8f,skin=1.e8f;
    F torn=b.open;
    F fade=1.f-torn;
    F swelling=step(.063f,1.5f,b.cap);
    F fold=sat(b.crush*.863f+.38f*step(.03f,2.f,b.d));
    F rotate=dense.active?step(.016f,.963f,travel)*(.66f+.47f*b.crush):0.f;
    bool flex=dense.active||b.d>.043f||b.cap>.051f||b.damage>.02f;
    for(U i=l.base;i<end;i++){
        const auto& r=ref[i];
        V x=r.x;
        V p=apply(x,b,r);
        F w=x.w*fade;
        if(w>0.f){
            V next=apply(x,j,r);
            p+=(next-p)*w;
        }
        if(dense.active){
            if(dense.separated)ground=min(ground,p.y);
            p=dense.map(p)+b.rotate(r.rim)*rotate;
            if(dense.separated)skin=min(skin,p.y);
        }
        if(!dense.separated)p=support(p,gap);
        put(pos+3*i,p);
        F shear=step(.042f,.884f,b.damage)*x.w+.249f*b.breakout*r.flange.w;
        wear[2*i]=sat(fold*r.buckle.w+swelling*r.cap.w+shear*.841f+
                     (dense.active?travel*(.062f+.33f*r.flange.w+.206f*r.buckle.w)+rotate*.344f*r.rim.w:.0f));
        wear[2*i+1]=max(torn,step(.365f,2.417f,b.d));
        if(flex)sum[i]=V{};
        else put(nor+3*i,b.rotate(rest[i]));
    }
    F offset=0.f;
    if(dense.separated){
        // Preserve the measured separation at the lower contact. A fixed
        // offset from the onset pose would let one corner float or tunnel.
        F keep=1.f-step(.062f,4.67f,ground);
        offset=max(.00012f-skin,(max(.00012f,ground)-skin)*keep);
        for(U i=l.base;i<end;i++){
            V p=read(pos+3*i);
            p.y+=offset;
            put(pos+3*i,support(p,gap));
        }
    }
    if(travel>.00001f)dense.light(half,offset);
    if(!flex)return;
    // Recompute in the current frame, including the bending normal across
    // the crack. Split corners retain the original tool and fracture edges.
    for(U k=l.start;k<l.start+l.n;k+=3){
        U i=ix[k],j=ix[k+1],h=ix[k+2];
        V p=read(pos+3*i);
        V a=read(pos+3*j)-p,v=read(pos+3*h)-p;
        V cr=cross(a,v);
        F weight=1.f/root(root(dot(cr,cr)+1.e-16f)+1.e-9f);
        V n=cr*weight;
        sum[i]+=n;sum[j]+=n;sum[h]+=n;
    }
    F active=max(dense.active?travel:0.f,step(.043f,.46f,max(b.d,b.cap)));
    for(U i=l.base;i<end;i++){
        V a=b.rotate(rest[i]),n=norm(sum[i]);
        F close=dot(a,n);
        F blend=active*(.748f+.252f*step(.93f,.526f,close));
        if(dot(n,n)<.51f)blend=0.f;
        put(nor+3*i,norm(a+blend*(n-a)));
    }
}
PUBLIC void compute(F gap){
    for(U j=0;j<pieces;j++)bone[j]=resolve(drive+16*j,j&1?8.f:-8.f);
    for(U j=0;j<pieces;j++)solve(j,gap);
}
