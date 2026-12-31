// Rig a double skin. Shape matching at both lips and the centre of a tear,
// inverse-transpose normals through compression, and a rounded die rim.
#define PUBLIC extern "C" __attribute__((visibility("default")))
using U=unsigned;
using H=unsigned short;
using B=unsigned char;
using F=float;
using V=F __attribute__((ext_vector_type(4)));
constexpr U N=591872,L=206848,S=236544,P=1936;
static F rest[3*N],normals[3*N],xyz[3*N],dir[3*N];
static F matrix[12*P],thick[P],ao[S],shadow[N];
static U range[3*P],knots[2*L],map[3*N];
static B start[S],end[S];
static U n,links,num,sites;
static F radius;
// Refine only those faces which straddle the shoe's rolled lip. Every
// bisection inserts one vertex and one triangle without touching the
// immutable source topology. The extra stream records material coordinates.
constexpr U E=73728,T=1600000;
static U source[T],indexOut[T+3*E],parents[2*E],indices,added;
static F fraction[E],rim[N],level;
static bool overflow;
// Account for arc chord sag without shifting material on the open bed.
constexpr F edge=.438f,skin=.011f;
PUBLIC U topology(U count,U capacity){
    if(count>T||capacity!=E||n+E>N||count%3)return 0;
    indices=count;
    return 1;
}
static F max(F a,F b){return a>b?a:b;}
static F min(F a,F b){return a<b?a:b;}
static F clamp(F a){return max(0.f,min(1.f,a));}
static F dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}
static V read(F* p){return {p[0],p[1],p[2],0.f};}
static void put(F* p,V a){p[0]=a.x;p[1]=a.y;p[2]=a.z;}
PUBLIC U init(U cnt,U pairs,U parts,U probes,F die){
    if(cnt>N||pairs>L||parts>P||probes>S)return 0;
    n=cnt;links=pairs;num=parts;sites=probes;radius=die;
    return 1;
}
PUBLIC void* slot(U k){
    void* streams[]={rest,normals,xyz,dir,matrix,thick,range,knots,map,start,end,shadow,source,indexOut,parents,fraction};
    return k<16?streams[k]:nullptr;
}
static F weighted(U k){return (k>>24)*ao[k&0xffffff];}
PUBLIC void light(F t){
    for(U i=0;i<sites;i++)ao[i]=(F(start[i])+t*(F(end[i])-F(start[i])))*(1.f/(255*63));
    for(U i=0;i<n;i++)shadow[i]=weighted(map[3*i])+weighted(map[3*i+1])+weighted(map[3*i+2]);
}
static V support(V p,F gap){
    if(p.y<0.f&&p.x*p.x+p.z*p.z>193.f*193.f)return p;
    p.y=max(.002f,p.y);
    if(p.y<=gap-skin)return p;
    F d=p.x*p.x+p.z*p.z;
    F r=radius+skin;
    if(d>=r*r)return p;
    F radial=__builtin_sqrtf(d);
    F pad=.005f+(skin-.005f)*clamp((radial-radius+2.f)/1.35f);
    F a=radial-r,b=gap-pad-p.y;
    if(b>=0.f)return p;
    // Roundover, including projection onto the outside cylinder for a
    // bending edge. At the flat centre no division by radius is necessary.
    if(a>-edge&&b>-edge){
        F u=a+edge,v=b+edge;
        F w=max(0.f,edge/__builtin_sqrtf(u*u+v*v)-1.f);
        F gain=1.f+w*u/radial;
        p.x*=gain;p.z*=gain;p.y-=v*w;
    }else if(a>b&&radial>.0001f){
        F gain=r/radial;
        p.x*=gain;p.z*=gain;
    }else p.y+=b;
    return p;
}
// Test chords against the actual rolled lip. A long, nearly tangential
// sliver can cross the fillet even if both vertices and the middle clear it.
constexpr F tolerance=.0075f;
static F shell;
struct Cut { F t=0,error=tolerance;V point{}; };
static inline void trial(V a,V b,F t,Cut& best){
    if(t<=.00001f||t>=.99999f)return;
    V v=a+(b-a)*t;
    if(v.y<level+best.error)return;
    F r=__builtin_sqrtf(v.x*v.x+v.z*v.z);
    if(r>=shell-best.error)return;
    F x=r-shell+edge,y=level-v.y+edge;
    F u=max(0.f,x),w=max(0.f,y);
    F len=__builtin_sqrtf(u*u+w*w);
    F deep=edge-len-min(0.f,max(x,y));
    if(deep<=best.error)return;
    // An interior chord turns around the outside of the roundover. At
    // a medial-axis crossing there is no unique closest surface normal.
    if(len<.00001f){u=w=.70710678f;}
    else{u/=len;w/=len;}
    F gain=(shell-edge+(edge+.0025f)*u)/max(.00001f,r);
    v.x*=gain;v.z*=gain;
    v.y=level+edge-(edge+.0025f)*w;
    best={t,deep,v};
}
static inline Cut crossing(U i,U j){
    V a=read(xyz+3*i),b=read(xyz+3*j);
    Cut cut;
    if(max(a.y,b.y)<=level+tolerance)return cut;
    V d=b-a;
    F width=d.x*d.x+d.z*d.z;
    F low=min(rim[i],rim[j]);
    if(low>=-tolerance&&(low+tolerance)*(low+tolerance)>=width)return cut;
    F t=width>1.e-12f?clamp(-(a.x*d.x+a.z*d.z)/width):0.f;
    V c=a+d*t;
    if(c.x*c.x+c.z*c.z>=(shell-tolerance)*(shell-tolerance))return cut;
    // The distance to this convex, rounded tool has a monotone directional
    // derivative on an edge. Only the interval between minimum radius and
    // maximum height can contain its minimum. No inverse trig is needed.
    F l=d.y>0.f?t:0.f,r=d.y>0.f?1.f:t;
    if(r-l<.000001f){trial(a,b,t,cut);return cut;}
    for(int k=0;k<12;k++){
        F u=(l+r)*.5f;
        V p=a+d*u;
        F rad=__builtin_sqrtf(p.x*p.x+p.z*p.z);
        F x=rad-shell+edge,y=level-p.y+edge;
        F dr=p.x*d.x+p.z*d.z;
        F derivative=(x>0.f||y>0.f)?max(x,0.f)*dr-max(y,0.f)*d.y*rad:
                                     x>y?dr:-d.y*rad;
        if(derivative<0.f)l=u;else r=u;
    }
    trial(a,b,(l+r)*.5f,cut);
    return cut;
}
static inline void face(U slot,U i,U j,U k){
    indexOut[slot]=i;indexOut[slot+1]=j;indexOut[slot+2]=k;
}
static void divide(U slot,U i,U j,U k,U depth){
    Cut a=crossing(i,j),b=crossing(j,k),c=crossing(k,i);
    if(b.error>a.error&&b.error>=c.error){
        U z=i;i=j;j=k;k=z;a=b;
    }else if(c.error>a.error&&c.error>b.error){
        U z=k;k=j;j=i;i=z;a=c;
    }
    face(slot,i,j,k);
    if(a.t==0.f||depth>=13)return;
    if(added>=E){overflow=true;return;}
    U h=added++,v=n+h;
    parents[2*h]=i;parents[2*h+1]=j;fraction[h]=a.t;
    put(xyz+3*v,a.point);
    rim[v]=__builtin_sqrtf(a.point.x*a.point.x+a.point.z*a.point.z)-shell;
    V x=read(dir+3*i),y=read(dir+3*j);
    V norm=x+(y-x)*a.t;
    put(dir+3*v,norm*(1.f/__builtin_sqrtf(dot(norm,norm)+1.e-15f)));
    shadow[v]=shadow[i]+(shadow[j]-shadow[i])*a.t;
    divide(slot,i,v,k,depth+1);
    divide(indices+3*h,v,j,k,depth+1);
}
PUBLIC int pose(F gap,F join,F strain){
    for(U i=0;i<num;i++){
        F* m=matrix+12*i;
        V X={m[0],m[4],m[8],0},Y={m[1],m[5],m[9],0},Z={m[2],m[6],m[10],0};
        V C={m[3],m[7],m[11],0};
        F h=thick[i];
        V B=Y*h,K=Y/h;
        U first=range[3*i],last=first+range[3*i+1]*2+range[3*i+2]*3;
        for(U j=first*3;j<last*3;j+=3){
            V p=X*rest[j]+B*rest[j+1]+Z*rest[j+2]+C;
            V a=X*normals[j]+K*normals[j+1]+Z*normals[j+2];
            if(strain>0.f){
                F r=__builtin_sqrtf(p.x*p.x+p.z*p.z);
                F t=clamp((radius-r)/.87f);
                F w=strain*t*t*(3.f-2.f*t);
                p.y*=1.f-w;
                p.x*=1.f+.08f*w;p.z*=1.f+.08f*w;
                a.y/=1.f-w;
            }
            put(xyz+j,support(p,gap));
            put(dir+j,a*(1.f/__builtin_sqrtf(dot(a,a)+1.e-18f)));
        }
    }
    F cut=join*join;
    for(U i=0;i<links;i++){
        U a=knots[2*i]*3,b=knots[2*i+1]*3;
        V p=read(xyz+a),q=read(xyz+b),d=p-q;
        F e=dot(d,d);
        if(e>=cut)continue;
        F k=.5f*clamp((cut-e)/(.696f*cut));
        V z=d*k;
        put(xyz+a,support(p-z,gap));put(xyz+b,support(q+z,gap));
        // The wall has its own sharp normal. Average only in the resting
        // tangent plane while the two material charts are still joined.
        V j=read(dir+a),l=read(dir+b);
        if(dot(j,l)>.838f){
            V w=(j-l)*k;
            put(dir+a,j-w);put(dir+b,l+w);
        }
    }
    for(U i=0;i<num;i++){
        U a=range[i*3]*3,b=range[i*3+1]*3,d=range[i*3+2]*3;
        for(U j=0;j<d;j++){
            xyz[a+b*2+j]=xyz[a+j];xyz[a+b*2+d*2+j]=xyz[a+b+j];
        }
    }

    added=0;overflow=false;level=gap-skin;shell=radius+skin;
    for(U i=0;i<n;i++){
        F x=xyz[3*i],z=xyz[3*i+2];
        rim[i]=__builtin_sqrtf(x*x+z*z)-shell;
    }
    for(U h=0;h<indices;h+=3){
        U i=source[h],j=source[h+1],k=source[h+2];
        if(max(xyz[3*i+1],max(xyz[3*j+1],xyz[3*k+1]))<=level+tolerance)face(h,i,j,k);
        else divide(h,i,j,k,0);
    }
    return overflow?-1:int(added);
}
