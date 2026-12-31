// A moving near field for the individual printed chips. The inverse
// ellipse, rather than a circumscribed box, is used for the radial test.
constexpr U rays=18;
static F owner[cap],light[bodies*rays*16];
struct Region {
    V c,x,y,z;
    F radius;
};
static Region bowl[bodies];
static void neighbourhood(){
    for(U j=0;j<count;j++){
        const auto& f=pose[j];
        const auto& b=cell[j];
        F r=b.radius(b.center());
        V y=f.T,x=f.X*r,z=f.Z*r;
        F det=dot(x,cross(y,z));
        F half=.5f*mag(f.Y)*(b.hi-b.lo);
        F rad=root(max(dot(x,x),dot(z,z))+half*half);
        auto& q=bowl[j];
        q={f.C,cross(y,z)/max(.000001f,det),y,cross(x,y)/max(.000001f,det),rad};
        q.c.w=half;q.x.w=b.color;
    }
    for(U j=0;j<count;j++){
        U list[rays];F d[rays];U used=0;
        const auto& a=bowl[j];
        auto& seg=cell[j];
        for(U i=0;i<count;i++){
            if(j==i||!drive[i].live)continue;
            const auto& b=bowl[i];
            V p=b.c-a.c;
            F sqr=dot(p,p);
            if(sqr>sq(19.f+a.radius+b.radius))continue;
            if(cell[i].tag==seg.tag){
                U k=i<j?i:j,end=i>j?i:j;
                for(;k<end;k++)if(cell[k].cut<=drive[j].t)break;
                if(k==end)continue;
            }
            F gap=root(sqr)-.78f*b.radius;
            if(used==rays&&gap>=d[used-1])continue;
            U k=used<rays?used++:rays-1;
            while(k>0&&gap<d[k-1]){d[k]=d[k-1];list[k]=list[k-1];k--;}
            list[k]=i;d[k]=gap;
        }
        for(U k=0;k<used;k++){
            F* at=light+16*(j*rays+k);
            const auto& b=bowl[list[k]];
            put(at,b.c);at[3]=b.c.w;put(at+4,b.x);at[7]=b.x.w;
            put(at+8,b.y);at[11]=b.radius;put(at+12,b.z);at[15]=.0f;
        }
        if(used<rays)light[16*(j*rays+used)+3]=-1.f;
    }
}
