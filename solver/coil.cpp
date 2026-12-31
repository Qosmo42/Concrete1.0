#include "coil-solve.h"
namespace coil {
static void write(){
    for(int i=0;i<=N;i++){
        auto a=pose+i*16;
        const auto &x=X[i];
        const V u=x.R.apply(surf[i].radial),v=x.R.apply(surf[i].upright);
        a[0]=x.x.x;a[1]=x.x.y;a[2]=x.x.z;
        a[3]=u.x;a[4]=u.y;a[5]=u.z;
        a[6]=v.x;a[7]=v.y;a[8]=v.z;
        a[9]=squeezing[i];a[10]=burnish[i];a[11]=distance[i];a[12]=coor[i];
        a[13]=i<N?fiber[i].torque:0.;a[14]=i<N?fiber[i].bending:0.;
        double seat=0.;for(int j=1;j<=4;j++)seat+=scar[i][j].F;
        a[15]=seat;
    }
}
static double statics(){
    build(false,false,false);
    // Infinitesimal axial force applied on the centreline of a constant
    // pitch helix, carried to the end section as a force-couple pair.
    K.diag[0].a+=I(1.e15);K.diag[0].d+=I(1.e17);
    Twist load={-ey,X[N].ref.cross(ey)};
    rhs[N]+=load;
    K.factor();K.substitute(rhs);
    return 1./rhs[N].dot(load);
}
}
API void *data(int i){using namespace coil;return i==1?(void*)report:i==2?(void*)pose:i==3?(void*)trace:(void*)input;}
API void init(int n,int m,double h,double radius,double bottom,double muW,double muS){
    using namespace coil;
    for(auto &q:report)q=0.;
    for(auto &v:scar)for(auto &q:v)q={};
    for(int i=0;i<=n;i++)burnish[i]=squeezing[i]=coor[i]=distance[i]=0.;
    for(auto &a:attached)a=-5.;
    damping=kinetic=prior=accum=work=peakResidual=0.;
    begin(n,m,h,radius,bottom,muW,muS);
}
API double exact(){return coil::statics();}
API void snapshot(){coil::write();}
API double solve(double dt,double target,double k,double relief,int retry){
    return coil::stepOnce(dt,target,k,relief,retry);
}
#include "coil-modes.h"
API float *spectrum(){return coil::modes::result;}
API int ring(int id,int kind){return coil::modes::scan(id,kind);}
