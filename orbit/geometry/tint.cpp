#include "tint.h"
using namespace tint;
#define API extern "C" __attribute__((visibility("default")))
static constexpr U cap=571000,rows=6100,charts=65000,sheets=196;
static constexpr U sectors=60,span=3,stepY=2;
static F pos[3*cap],normal[3*cap],ref[3*cap],uv[4*cap],wear[2*cap];
static U stream[6*cap],small[2*cap];
static F die=54.f,head=111.f,duration;
static U n=0,idx=0,count=0,alt=0;
#include "tint_light.h"
static U pair[2*cap],joins=0;
struct Span {U i,j;F time;};
static Span stitch[rows];
static U joinCount=0;
static void triangle(U i,U j,U k,bool lite){
    auto& a=lite?alt:idx;auto* t=lite?small:stream;
    if((lite&&a+3>2*cap)||(!lite&&a+3>6*cap))__builtin_trap();
    t[a++]=i;t[a++]=j;t[a++]=k;
}
static void connect(U a,U b,U width,U jump,bool flip,bool lite){
    if(flip){auto c=a;a=b;b=c;}
    for(U i=0;i<width;i+=jump){
        U p=a+i,q=b+i;
        triangle(p,p+jump,q,lite);
        triangle(q,p+jump,q+jump,lite);
    }
}
static void weld(U a,U b){pair[2*joins]=a;pair[2*joins+1]=b;joins++;}
struct Belt {
    U section,base;
    F fraction,height,rho,birth;
    int edge;
    bool face;
};
static Belt belts[rows];static U strips=0;
struct Coord{F x,z,h,roll;};
static Coord sample0[278000];
static F grain(F x,F y, int seed){
    int i=int(__builtin_floorf(x)),j=int(__builtin_floorf(y));
    F u=ease(x-F(i)),v=ease(y-F(j));
    auto z=[seed](int k,int l){
        U h=U(k)*0x49ab6c31u+U(l)*0x47bf3319u+U(seed)*0xc782663bu;
        h^=h>>14;h*=0x718a5a61u;h^=h>>17;h*=0x7bf7810du;h^=h>>14;
        return F(h>>8)*(2.f/16777216.f)-1.f;
    };
    return mix(mix(z(i,j),z(i+1,j),u),mix(z(i,j+1),z(i+1,j+1),u),v);
}
static inline F crack(F x,F z,int edge){
    auto& b=cell[edge];
    F a=b.angle,u=sn(a)*x+cs(a)*z,v=cs(a)*x-sn(a)*z;
    F len=min(b.hi-b.lo,cell[edge+1].hi-b.hi);
    F cleavage=grain(v*.58f,u*.38f,edge*11+3);
    F chunks=grain(v*1.281f+.36f*cleavage,u*1.253f,edge*5+1);
    F powder=grain(x*3.234f,z*3.038f,edge*3+13);
    F slip=step(.451f,.563f,.31f*cleavage+.25f*chunks+.049f*v+.487f);
    F shift=b.facet*u+.367f*cleavage+.198f*chunks+.091f*powder+.146f*(slip-.5f);
    return shift*min(1.f,len*.257f);
}
static U belt(int j,F f,F rho,bool face,int edge,F when){
    const auto& g=cell[j];
    const F y=mix(g.lo,g.hi,f),r=g.radius(y);
    int side=edge>=0?edge:(f<.5f?int(g.prior):(g.next>=0?j:-1));
    bool detail=side>=0&&cell[side].cut<=duration;
    bool natural=(g.prior<0&&f<.5f)||(g.next<0&&f>=.5f);
    F taper=1.f;
    if(natural){
        F round=(1.f-step(.0f,.327f,min(y,g.len-y)));
        taper=1.f-.216f*round/r;
    }
    F blend=detail?step(.081f,.5f,abs(f-.5f)):0;
    U start=n;
    if(strips>=rows||n+sectors+1>278000)__builtin_trap();
    belts[strips++]={U(j),start,f,y,rho,when,edge,face};
    for(U k=0;k<=sectors;k++,n++){
        F h=F(k)/F(sectors),a=(h-.5f)*2.f*pi+g.spin;
        F x=sn(a)*taper*rho,z=cs(a)*taper*rho;
        F v=detail?blend*crack(x*r,z*r,side):0;
        F l=.042f*sn(19.f*a+.179f*y+g.tag)+.064f*sn(3.0f*a+g.tag-.12f*y);
        F chip=detail?.068f*step(.37f,1.f,sn(11*a+g.tag)*sn(7.f*a-.38f*g.tag))*
                      step(.682f,.991f,rho)*blend:0;
        F notch=detail?blend*step(.42f,.938f,grain(1.31f*x*r,1.4f*z*r,side+9))*.091f:0;
        F w=1.f-chip-notch+.0027f*sn(5.f*a+g.tag);
        owner[n]=F(j);
        sample0[n]={x*w,z*w,v,l};
        put(ref+n*3,V{x*r,y+v,z*r,0});
        uv[4*n]=h;uv[4*n+1]=y/g.len;uv[4*n+2]=g.color;uv[4*n+3]=face&&edge>=0?1.f:0.f;
    }
    weld(start,start+sectors);
    return start;
}
static void core(){
    U prior=0;
    for(U j=0;j<count;j++){
        const auto& g=cell[j];
        U last=0,low=0;
        for(U k=0;k<=6;k++){
            F p=F(k)/6.f;
            if(k==1)p=.109f;
            if(k==5)p=.891f;
            if(k==1&&g.prior<0)p=.299f/(g.hi-g.lo);
            if(k==5&&g.next<0)p=1.f-.284f/(g.hi-g.lo);
            U first=belt(j,p,1.f,false,-1,0);
            if(k)connect(last,first,sectors,1,false,false);
            if(k&&k%3==0)connect(low,first,sectors,3,false,true);
            if(k%3==0)low=first;
            if(!k&&g.prior>=0)stitch[joinCount++]={prior,first,cell[j-1].cut};
            last=first;
        }
        prior=last;
        for(int high=0;high<2;high++){
            int edge=high?(g.next>=0?int(j):-1):int(g.prior);
            F time=edge<0?0.f:cell[edge].cut;
            if(time>duration)continue;
            U res=edge<0?6:10;
            for(U k=0;k<=res;k++){
                F rr=1.f-F(k)/F(res);
                if(k==1)rr=.954f;
                U first=belt(j,F(high),rr,true,edge,time);
                if(k)connect(last,first,sectors,1,!high,false);
                if(k&&!(k%2))connect(low,first,sectors,3,!high,true);
                if(!(k%2))low=first;
                last=first;
            }
        }
    }
}

struct Patch{int low,rows,left,right;};
static Patch tiles[sheets];
static Node nodes[charts];
static V tangent[charts],drape[charts*span],nudge[charts*span];
static F recoil[3*charts];
static U coverStart=0,pieces=0,sides=0,wide=0;
static inline V c3(V a,V b,V c,V d,F t){
    V x=.5f*(c-a),z=.5f*(d-b);
    return b+t*(x+t*(3.f*(c-b)-2.f*x-z+t*(x+z+2.f*(b-c))));
}
static void layout(){
    coverStart=n;wide=(sides-1)*span+1;
    for(U s=0;s<pieces;s++){
        auto& g=tiles[s];
        U height=(g.rows-1)*stepY;
        U a=n;
        if(a+(height+1)*wide>=cap)__builtin_trap();
        for(U j=0;j<=height;j++){
            U q=g.low+j/stepY,r=q+U(j<height);
            F v=F(j%stepY)/stepY;
            const auto& one=nodes[q*sides];
            const auto& two=nodes[r*sides];
            const auto& b=cell[int(one.j)];
            F y=mix(one.h,two.h,v);
            for(U i=0;i<wide;i++,n++){
                F u=F(i)/(wide-1),phi=b.spin+(u-.5f)*2.f*pi*(1.f+seam);
                owner[n]=one.j;
                put(ref+3*n,V{b.r*sn(phi),y,b.r*cs(phi),0});
                uv[4*n]=u;uv[4*n+1]=(y-8.81f)/(b.len-12.9f-8.81f);
                uv[4*n+2]=b.color;uv[4*n+3]=2.f;
            }
            if(j)connect(n-2*wide,n-wide,wide-1,1,false,false);
            if(j&&!(j%stepY))connect(n-(stepY+1)*wide,n-wide,wide-1,span,false,true);
        }
    }
}
static void jacket(){
    // Solve the low-resolution membrane in material coordinates. The
    // web player adds a bicubic limit surface between the cloth samples.
    for(U s=0;s<pieces;s++){
        const auto& h=tiles[s];
        for(int row=h.low;row<h.low+h.rows;row++){
            U base=row*sides;
            for(U i=0;i<sides;i++){
                int id=base+i;
                const auto& node=nodes[id];
                const auto& d=coating(node);
                V k=fromLocal(U(node.j),read(recoil+id*3));
                V p=d.rest+k;p.w=d.score;
                tangent[id]=p;
            }
        }
    }
    for(U s=0;s<pieces;s++){
        auto& h=tiles[s];
        if(h.left>=0)for(U i=0;i<sides;i++){
            U a=h.low*sides+i,b=a-sides;
            auto& edge=cell[h.left];
            F t=mix(edge.cut,edge.tear,.67f+.283f*cs(nodes[a].phi-edge.angle));
            if(drive[h.left].t<t)tangent[a]=tangent[b]=.5f*(tangent[a]+tangent[b]);
        }
        for(int j=0;j<h.rows;j++){
            V* pts=tangent+(h.low+j)*sides;
            for(U k=0;k<wide;k++){
                U j0=k/span;
                V b=pts[j0],c=j0<sides-1?pts[j0+1]:b;
                V a=j0>0?pts[j0-1]:2.f*b-c;
                V d=j0+2<sides?pts[j0+2]:2.f*c-b;
                U l=(h.low+j)*wide+k;
                drape[l]=k%span?c3(a,b,c,d,F(k%span)/span):b;
                nudge[l]=norm(c-a);
            }
        }
    }
    U n0=coverStart;
    for(U s=0;s<pieces;s++){
        auto& h=tiles[s];
        U height=(h.rows-1)*stepY;
        const auto& low=nodes[h.low*sides];
        U owner=U(low.j);
        U first=n0;
        F t=drive[owner].t;
        for(U j=0;j<=height;j++){
            U row=j/stepY;
            U u=(row+h.low)*wide;
            V* p=drape+u;
            F x=F(j%stepY)/stepY;
            bool bottom=j*2<height;
            int tear=bottom?h.left:h.right;
            F loose=tear<0?0:step(cell[tear].cut,cell[tear].tear+.005f,t);
            F fibre=loose*step(3.61f,0.f,F(bottom?j:height-j));
            for(U k=0;k<wide;k++,n0++){
                U m=n0*3;
                if(drive[owner].live<.5f){put(pos+m,V{});continue;}
                V b=p[k],c=j<height?p[k+wide]:b;
                V a=row>0?(p-wide)[k]:2.f*b-c;
                V d=row+2<U(h.rows)?p[k+2*wide]:2.f*c-b;
                V q=x?c3(a,b,c,d,x):b;
                wear[2*n0]=q.w;wear[2*n0+1]=fibre;q.w=0;
                if(fibre>.001f){
                    V along=c-a;along.w=0;along=norm(along);
                    V outward=norm(cross(nudge[u+k],along));
                    F seed=F(tear)*.789f;
                    F r=F(k)*1.739f+seed;
                    F chip=.112f*sn(7.061f*r)+.131f*sn(1.111f*r+seed)+.124f*sn(4.921f*r);
                    F flare=.122f*sn(2.331f*r+seed)+.073f*sn(9.431f*r+seed)+.067f;
                    q+=fibre*(chip*along+flare*outward);
                }
                put(pos+m,contact(q,head,die,.022f));
            }
        }
        if(h.left>=0&&t<cell[h.left].tear){
            const auto& edge=cell[h.left];
            for(U k=0;k<wide;k++){
                F phi=cell[owner].spin+(F(k)/(wide-1)-.5f)*2.f*pi*(1.f+seam);
                F when=mix(edge.cut,edge.tear,.67f+.283f*cs(phi-edge.angle));
                if(t<when){
                    auto u=pos+3*(first+k);
                    V a=.5f*(read(u)+read(u-3*wide));
                    put(u,a);put(u-3*wide,a);
                }
            }
        }
    }
}
static void solids(){
    for(U i=0;i<strips;i++){
        auto& b=belts[i];
        int j=b.section;
        auto& u=drive[j];
        if(!u.live||u.t<b.birth){
            for(U k=b.base;k<=b.base+sectors;k++)put(pos+3*k,V{});
            continue;
        }
        F y=b.height;
        auto z=ring(j,y,b.fraction);
        const auto& m=cell[j];
        F heat=mix(z.soft,z.distort,.429f);
        F exposed=b.face&&b.edge>=0?step(b.birth,b.birth+.021f,u.t):0.f;
        U end=b.base+sectors;
        for(U k=b.base;k<=end;k++){
            auto w=sample0[k];
            F phi=(F(k-b.base)/sectors-.5f)*2.f*pi+m.spin;
            F swell=lobes(j,phi,y,z);
            V v=z.C+swell*(z.X*w.x+z.Z*w.z)+z.Y*(w.h*(1.f-.36f*heat)+w.roll*exposed*(1.f-b.rho)*b.rho);
            if(z.distort>.001f){
                V lateral=pose[j].Q*sn(m.tag)+pose[j].W*cs(m.tag);
                F drift=sn(y*.663f+m.tag*1.41f);
                v+=z.distort*lateral*(.227f*drift);
            }
            put(pos+3*k,contact(v,head,die));
            wear[2*k]=max(heat,min(1.5f,u.wear));wear[2*k+1]=exposed;
        }
    }
    for(U a=0;a<joinCount;a++){
        auto& e=stitch[a];
        if(drive[belts[e.j/(sectors+1)].section].t<e.time){
            for(U k=0;k<=sectors;k++){
                F *p=pos+3*(e.i+k),*q=pos+3*(e.j+k);
                V v=.5f*(read(p)+read(q));
                put(p,v);put(q,v);
            }
        }
    }
}

static inline void accumulate(U i,V u){put(normal+i,read(normal+i)+u);}
static inline void merge(U i,U j){
    F *a=normal+3*i,*b=normal+3*j;V v=read(a)+read(b);
    put(a,v);put(b,v);
}
static void normals(){
    for(U i=0;i<n;i++)put(normal+3*i,V{});
    for(U k=0;k<idx;k+=3){
        U a=stream[k]*3,b=stream[k+1]*3,c=stream[k+2]*3;
        V u=read(pos+a),d=cross(read(pos+b)-u,read(pos+c)-u);
        accumulate(a,d);accumulate(b,d);accumulate(c,d);
    }
    for(U j=0;j<joins;j++)merge(pair[2*j],pair[2*j+1]);
    for(U j=0;j<joinCount;j++){
        auto& e=stitch[j];
        if(drive[belts[e.j/(sectors+1)].section].t<e.time){
            for(U k=0;k<=sectors;k++)merge(e.i+k,e.j+k);
        }
    }
    // A pressed vertex may have no incident area on the fine surface
    // while the coarser reflection triangle still does. Recover that
    // face direction before normalization for the reflection camera.
    for(U k=0;k<alt;k+=3){
        U a=small[k]*3,b=small[k+1]*3,c=small[k+2]*3;
        auto empty=[](U i){V v=read(normal+i);return dot(v,v)<1.e-18f;};
        if(!empty(a)&&!empty(b)&&!empty(c))continue;
        V x=read(pos+a),v=cross(read(pos+b)-x,read(pos+c)-x);
        if(empty(a))put(normal+a,v);
        if(empty(b))put(normal+b,v);
        if(empty(c))put(normal+c,v);
    }
    for(U j=0;j<n;j++){
        V v=read(normal+3*j);
        put(normal+3*j,dot(v,v)>1.e-20f?norm(v):V{0,1,0,0});
    }
}
API void* slot(int k){
    switch(k){
      case 0:return drive; case 1:return cell; case 2:return tiles; case 3:return nodes;
      case 4:return recoil;case 5:return stream;case 6:return pos;case 7:return normal;
      case 8:return wear;case 9:return ref;case 10:return uv;case 11:return small;
      case 12:return owner;case 13:return light;
    }
    return nullptr;
}
API U create(U size,U bands,U lengths,U width,F radius,F seconds){
    if(size>bodies||bands>sheets||lengths*width>charts||width<3)return 0;
    duration=seconds+.0001f;count=size;die=radius;sides=width;pieces=bands;
    n=idx=alt=strips=joins=joinCount=0;
    core();
    if(pieces)layout();
    return n;
}
API U length(U test){return test?alt:idx;}
API void update(F gap){
    head=gap;prepare(count);neighbourhood();
    solids();
    if(pieces)jacket();
    normals();
}
