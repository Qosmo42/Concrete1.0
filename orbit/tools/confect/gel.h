#pragma once
// Material point solve in millimetres and seconds. Stress is stored in
// kinematic form. All mass and stress units are restored in the load trace.
#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <string>
#include <vector>
#include <chrono>
using namespace std;
using F=float;
using U=F __attribute__((vector_size(16)));
inline F sq(F a){return a*a;}
inline F dot(U a,U b){U v=a*b;return v[0]+v[1]+v[2];}
inline F norm(U a){return sqrtf(max(1.e-23f,dot(a,a)));}
inline U unit(U a){return a*(1.f/norm(a));}
inline U vec(F x,F y,F z,F w=0.f){return U{x,y,z,w};}
inline U flat(U v){return U{v[0],0.f,v[2],0.f};}
inline F limit(F a,F lo,F hi){return max(lo,min(hi,a));}
inline F sat(F a){return limit(a,0.f,1.f);}
inline F cube(F a){return a*a*a;}
struct Matrix {
    U x{},y{},z{};
    U apply(U u)const{return x*u[0]+y*u[1]+z*u[2];}
    void outer(U a,U b){
        x+=b[0]*a;y+=b[1]*a;z+=b[2]*a;
    }
    Matrix operator+(const Matrix& a)const{return {x+a.x,y+a.y,z+a.z};}
    Matrix operator-(const Matrix& a)const{return {x-a.x,y-a.y,z-a.z};}
    Matrix operator*(F s)const{return {x*s,y*s,z*s};}
    Matrix operator*(const Matrix& a)const{return {apply(a.x),apply(a.y),apply(a.z)};}
    Matrix t()const{return {vec(x[0],y[0],z[0]),vec(x[1],y[1],z[1]),vec(x[2],y[2],z[2])};}
    F tr()const{return x[0]+y[1]+z[2];}
    F inner()const{U s=x*x+y*y+z*z;return s[0]+s[1]+s[2];}
    Matrix dev()const{
        F p=tr()*(1.f/3.f);return plus(-p);
    }
    Matrix plus(F diag)const{
        Matrix r=*this;
        r.x[0]+=diag;r.y[1]+=diag;r.z[2]+=diag;
        return r;
    }
};
struct Parameters{
    F h,dt,inv,bulk,mu,yield,tensile,viscosity,density,scale,forceUnit,spin,gravity,relax;
    F rad,plate,thick,wall,friction,grip,lub;
    int step,grid,limit,height,fps,sub,count,num,frames,subskip;
    void read(ifstream& f){
        f>>count>>num>>frames>>fps>>sub>>h>>bulk>>mu>>yield>>tensile>>viscosity>>density>>scale>>spin>>gravity>>relax;
        f>>rad>>plate>>thick>>wall>>friction>>grip>>lub;
        assert(f.good()&&count>0&&num>0&&frames>0);
        dt=1.f/(fps*sub);inv=1.f/h;
        forceUnit=1.e-6f*density*scale; // g mm s^-2 into N
        bulk/=forceUnit;mu/=forceUnit;yield/=forceUnit;tensile/=forceUnit;
        grid=int(396*inv)+8;height=int((plate+278)*inv)+12;
        limit=grid*grid*height;
        printf("dt %.4f ms · acoustic CFL %.3f · grid %d x %d · %d material points\n",dt*1000,dt*sqrt(bulk+mu*1.333f)*inv,grid,height,count);
    }
};
struct Particle {
    U p{},v{};
    Matrix C,T;
    F logJ=0.f,plastic=0.f,damage=0.f,vol=1.f,mass=1.f;
    int material=0,family=0,port=-1,passed=-1;
    U old{};
    F heat=0.f;
    void read(ifstream& f,const Parameters& c){
        F x,y,z;f>>x>>y>>z>>vol>>material>>family;
        mass=vol;old=p=vec(x,y,z);assert(vol>0.f);
    }
    // Updated stress in a rotating material frame. The core is tough
    // before yielding; after shear rupture it flows at a lower deviatoric
    // stress. The viscous branch remains active in the released strand.
    inline Matrix stress(const Parameters& c){
        F dt=c.dt,rate=C.tr();
        F exposure=sat((c.plate-p[1])/(c.thick+.5f*c.h));
        F expand=sat((c.plate-c.thick-p[1])/(1.2f*c.h));
        logJ=limit(logJ+dt*rate,-.484f,.213f);
        F J=1.f+logJ*(1.f+.5f*logJ);
        F pressure=c.bulk*logJ*(1.f-.791f*logJ);
        F tough=1.f+.082f*float(material-3);
        Matrix D=(C+C.t())*.5f;D=D.dev();
        Matrix W=(C-C.t())*(.5f*dt);
        Matrix basic=T+(W*T-T*W);
        Matrix trial=(basic+D*(2.f*c.mu*dt)).dev();
        F vm=sqrtf(1.5f*trial.inner()+1.e-16f);
        F y=c.yield*tough*(1.f-.51f*damage)*(1.f-.387f*exposure+.212f*expand);
        F fraction=min(1.f,y/vm);
        F inc=(vm-y)*(.3333333f/c.mu);
        plastic+=max(0.f,inc);
        damage=sat(plastic*.762f);
        F decay=c.relax*dt;
        T=trial*(fraction*(1.f-decay));
        heat=max(0.f,inc)*vm*c.forceUnit;
        // Tension softens when filaments stretch apart. Limiting the
        // tensile pressure lets an unsupported tip leave the die.
        F cap=c.tensile*(1.f-.43f*damage);
        if(pressure>cap){
            pressure=cap;
            logJ=min(logJ,cap/c.bulk+.0032f);
        }
        F shear=D.inner();
        F eta=c.viscosity*(1.f-.53f*exposure+.61f*expand)/sqrtf(1.f+.00068f*shear);
        Matrix force=(T+D*(2.f*eta)).plus(pressure);
        return force*(J*vol);
    }
};
struct Port {U center{};F radius=0.f;};
struct Boundary {
    U n{};
    F d=1.e5f;
    int port=-1;
    void gap(U normal,F depth){if(depth<d){d=depth;n=normal;}}
};
struct Node {
    U mom{};
    Boundary wall;
    U position{};
    bool known=false;
};
