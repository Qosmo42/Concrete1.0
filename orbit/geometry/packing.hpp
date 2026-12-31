// Updated Lagrangian deformation of the dense packing, interpolated on
// the original structured hexahedra. Holds and reversals map back to the
// *same* reference positions as forward loading. Per-half coordinates and
// free-flight offsets are handled in the host shell solver.
static V field[16384],gridO,gridF;
static F anchor[16*B],shade[16*B];
static U gridY,gridZ,gridYZ,gridX;
static F travel,baseHeight,ratio;
PUBLIC void chart(U nx,U ny,U nz,F x,F y,F z,F a,F b,F c){
    gridX=nx;gridY=ny;gridZ=nz;gridYZ=ny*nz;
    gridO={x,y,z,0};gridF={a,b,c,0};
}
PUBLIC void extrude(F u,F h,F q){
    travel=u;baseHeight=h;ratio=q;
}
static inline V shape(V p){
    V at=(p-gridO)*gridF;
    F x=min(max(0.f,at.x),F(gridX-1)),y=min(max(0.f,at.y),F(gridY-1)),z=min(max(0.f,at.z),F(gridZ-1));
    U i=x<gridX-1?U(x):gridX-2;
    U j=y<gridY-1?U(y):gridY-2;
    U k=z<gridZ-1?U(z):gridZ-2;
    x-=F(i);y-=F(j);z-=F(k);
    const V* a=field+i*gridYZ+j*gridZ+k;
    const V* b=a+gridYZ;
    V u=a[0]+(a[1]-a[0])*z;
    V v=a[gridZ]+(a[gridZ+1]-a[gridZ])*z;
    V w=b[0]+(b[1]-b[0])*z;
    V r=b[gridZ]+(b[gridZ+1]-b[gridZ])*z;
    u+=(v-u)*y;w+=(r-w)*y;
    V d=u+(w-u)*x;
    if(p.y>baseHeight)d.y+=(p.y-baseHeight)*(ratio-1.f);
    return p+d;
}
static inline V local(const Frame& b,V p){
    return V{dot(p,b.X),dot(p,b.Y),dot(p,b.Z),0};
}

struct Packing{
    bool active=false,separated=false;
    F fall=0.f;
    V centre,delta,before;
    Frame arrested;
    const Frame& b;
    Packing(U half,const Frame& frame):b(frame){
        F* row=drive+16*half;
        centre=read(row);
        active=travel>.00001f&&row[13]>.5f;
        separated=active&&row[14]>.000001f;
        if(!separated)return;
        F* saved=anchor+16*half;
        arrested=resolve(saved,half&1?8.f:-8.f);
        before=read(saved);
        delta=shape(before)-before;
        // Do not bend a detached plate through the grid as it tumbles.
        // Freeze the local strain at the measured instant of separation.
        fall=sat(centre.y/max(1.f,before.y));
    }
    inline V map(V p)const{
        if(!active)return p;
        if(!separated)return shape(p);
        V a=before+arrested.rotate(local(b,p-centre));
        V u=shape(a)-a-delta;
        V shift=delta;
        shift.y*=fall;
        return p+shift+b.rotate(local(arrested,u));
    }
    inline void light(U half,F adjust)const{
        F* loc=shade+16*half;
        V c=map(centre);
        c.y+=adjust;
        F a=7.915f,h=4.8f-b.d*.5f,u=7.904f+.17f*b.d+.14f*sat(b.d/.63f);
        auto span=[&](V e,F length){return (map(centre+e*length)-map(centre-e*length))*.5f;};
        V X=span(b.X,a),Y=span(b.Y,h),Z=span(b.Z,u);
        V unitY=norm(cross(Z,X)),unitX=norm(X),unitZ=cross(unitX,unitY);
        put(loc,c);loc[3]=max(.123f,abs(dot(Y,unitY)));
        put(loc+4,unitX);loc[7]=max(.17f,abs(dot(Z,unitZ)));
        put(loc+8,unitY);loc[11]=root(dot(X,X));
    }
};
