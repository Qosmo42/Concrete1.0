#pragma once
#include "../confect/gel.h"
#include <numeric>
using V=U;
static inline U cross(U a,U b){
    return U{a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0],0.f};
}
struct Options{
    int count,tets,facets,stitches,radial,juice,bodies,frames,fps,steps,iters;
    F pitch,G,lambda,massScale,gravity,visc,stick,margin,plastic,mu,loss,hard,die,dt,impulse,unitLoad;
    void read(ifstream& f){
        f>>count>>tets>>facets>>stitches>>radial>>juice>>bodies>>frames>>fps>>steps>>iters;
        f>>pitch>>G>>lambda>>massScale>>gravity>>visc>>stick>>margin>>plastic>>mu>>loss>>hard>>die;
        assert(f.good()&&steps>0&&iters>0&&radial>=2&&radial<=6&&juice>0);
        dt=1.f/(steps*fps);impulse=1.e-6f/(dt*dt);unitLoad=impulse/steps;
    }
};
// All coordinates are in mm, mass in g, time in seconds. A node on the
// prospective fracture belongs to just one of the two lips of the join.
struct Point{
    V x{},old{},initial{},velocity{},smooth{};
    F m=0.f,w=0.f;
    int patch=0,bond=-1;
    bool fluid=false;
    void read(ifstream& f){
        F x0,y,z;f>>x0>>y>>z;
        x=old=initial=vec(x0,y,z);
    }
};
struct Element{
    int a,b,c,d;
    F vol,shear,bulk,ls=0.f,lb=0.f,barrier=0.f,set=1.f,strain=0.f;
    Matrix g;
    void input(ifstream& f,Point* p,Options s){
        f>>a>>b>>c>>d;
        U x=p[b].x-p[a].x,y=p[c].x-p[a].x,z=p[d].x-p[a].x;
        F det=dot(cross(x,y),z);
        vol=abs(det)/6.f;
        assert(vol>.0001f);
        // Columns store the three nonconstant barycentric gradients.
        g=Matrix{cross(y,z),cross(z,x),cross(x,y)}*(1.f/det);
        shear=s.impulse/(vol*s.G);bulk=s.impulse/(vol*s.lambda);
        F m=.000961f*vol*.25f*s.massScale;
        for(auto j:{a,b,c,d})p[j].m+=m;
    }
    inline Matrix deformation(const Point* p)const{
        Matrix D{p[b].x-p[a].x,p[c].x-p[a].x,p[d].x-p[a].x};
        return D*g.t();
    }
    // Viscoplastic evolution of the stress-free metric. In the
    // material frame dev(F^T F) carries stretch, with rigid rotation
    // removed. Renormalize its determinant before a separate bounded
    // volumetric set representing collapsed foam cells.
    inline void creep(Point* p,F amt,F yield){
        Matrix D=deformation(p);
        F J=dot(D.x,cross(D.y,D.z));
        if(J<=.12f)return;
        Matrix H=(D.t()*D).dev();
        F a2=H.inner();
        F shrink=limit(.934f-J,0.f,.26f);
        if(a2<yield*yield&&shrink==0.f)return;
        F rate=.407f*amt*sat(1.f-yield/sqrtf(a2+.00001f));
        rate=min(rate,.118f/sqrtf(a2+.00001f));
        F next=max(.79f,set*(1.f-amt*.61f*shrink));
        Matrix M=(H*(-rate)).plus(1.f);
        F r=set/(next*dot(M.x,cross(M.y,M.z)));
        F v=r-1.f;
        M=M*(1.f+v*(.3333333f-v*.1111111f));
        g=M*g;
        strain+=sqrtf(a2)*rate;
        set=next;
    }
    // Simultaneous projection of the two terms of a compressible stable
    // neo-Hookean energy. The mixed 2x2 solve cancels prestress in the rest
    // configuration, even before the first Gauss-Seidel iteration.
    inline void solve(Point* p,F ratio){
        const Matrix k=deformation(p);
        Matrix co{cross(k.y,k.z),cross(k.z,k.x),cross(k.x,k.y)};
        F J=dot(co.x,k.x);
        F L=sqrtf(k.inner()+1.e-13f);
        Matrix B=co*g,S=(k*g)*(1.f/L);
        V B0=-B.x-B.y-B.z,S0=-S.x-S.y-S.z;
        F A=0.f,D=0.f,K=0.f;
        auto add=[&](F w,V s,V t){A+=dot(s,s)*w;D+=dot(t,t)*w;K+=dot(s,t)*w;};
        add(p[a].w,S0,B0);add(p[b].w,S.x,B.x);
        add(p[c].w,S.y,B.y);add(p[d].w,S.z,B.z);
        F den=D+bulk;
        F inv=1.f/((A+shear)*den-K*K);
        F u=-L-shear*ls,v=1.f+ratio-J-bulk*lb;
        F ds=(u*den-v*K)*inv;
        F db=(v*(A+shear)-u*K)*inv;
        ls+=ds;lb+=db;
        // Prevent a strongly pinched tetrahedron reversing orientation.
        if(J<.341f||barrier>0.f){
            F more=max(-barrier,(.292f-J-K*ds-D*db)/(D+.007f*bulk));
            barrier+=more;db+=more;
        }
        p[a].x+=p[a].w*(ds*S0+db*B0);
        p[b].x+=p[b].w*(ds*S.x+db*B.x);
        p[c].x+=p[c].w*(ds*S.y+db*B.y);
        p[d].x+=p[d].w*(ds*S.z+db*B.z);
    }
};
// A join is cohesive across the full thickness of the foam. No crack
// fronts or openings are supplied on the time line. Damage locally reduces
// toughness until a column of the join gives way.
struct Join{
    int a[6],b[6],j;
    F angle,limitStress,damage=0.f,previous=0.f,area=0.f,separation=0.f;
    V push{},normal{};
    bool broken=false;
    void input(ifstream& f,int id,Point* p,int count){
        f>>angle>>j>>limitStress;
        for(int k=0;k<count;k++){
            f>>a[k]>>b[k];
            p[a[k]].bond=p[b[k]].bond=id;
            assert(norm(p[a[k]].x-p[b[k]].x)<.0001f);
        }
    }
    void reference(Point* p,Join& before,Join& after,int count){
        V u=(p[after.a[0]].x-p[before.a[0]].x+p[after.a[count-1]].x-p[before.a[count-1]].x)*.25f;
        V v=p[a[count-1]].x-p[a[0]].x;
        normal=unit(cross(u,v));area=norm(cross(u,v));
        assert(area>.073f);
    }
    inline void weld(Point* p,int count){
        if(broken)return;
        for(int k=0;k<count;k++){
            auto& x=p[a[k]];auto& y=p[b[k]];
            V d=(x.x-y.x)/(x.w+y.w);
            push+=d;
            x.x-=d*x.w;
            y.x=x.x;
        }
    }
    F width(Point* p,int count)const{return norm(p[a[count-1]].x-p[b[count-1]].x);}
};
struct Tri {
    int a,b,c,side;
    void read(ifstream& f){f>>a>>b>>c>>side;}
};
