#include "mint-ring.h"
namespace mint {
static int reset(){
    auto a=input;
    nr=int(a[0]);nz=int(a[1]);micro=int(a[2]);side=int(a[3]);
    if(nr<2||nr>NR||nz<2||nz>NZ||micro<1||micro>18||side<8||side>size)return -1;
    R=a[5];H=a[6];Rdie=a[7];bore=a[8];depth=a[9];lip=a[10];maskRadius=a[11];travel=a[12];
    E=a[13];nu=a[14];Y=a[15];hardening=a[16];exponent=a[17];initial=a[18];
    mu=.5*E/(1.+nu);bulk=E/(3.-6.*nu);
    rho=a[19];Cp=a[20];pressureK=a[21];foundation=a[22];slideK=a[23];
    platenGrip=a[24];roughBase=a[25];sleeveFriction=a[26];pinLimit=a[27];formFactor=a[28];
    pistonMass=a[29];dashpot=a[30];inertia=a[31];hourglass=a[32]*mu;
    ramSpeed=angularLoss=ramDrag=ramEnergy=actualWork=shaft=0.;
    ram=oldRam=oil=inputWork=bodyHeat=surfaceHeat=slidingLoss=returnWork=0.;
    kOil=theta=lastSpeed=change=previousF=fixture=crest=0.;
    history=0;compressed=false;
    for(auto &x:report)x=0.;
    for(auto &x:faceMap)x=0.f;
    mesh();
    if(!relief::init(int(a[4]))||!relief::boreSetup())return -2;
    relief::start();
    report[26]=weight*1.e6;report[28]=R;report[46]=report[10]=initialV;
    report[48]=point[at(nr)].x.r;report[49]=H;report[59]=1.;
    return dots;
}
}
API void *data(int i){
    using namespace mint;
    if(i==0)return input;
    if(i==1)return report;
    if(i==2)return die;
    if(i==3)return faceMap;
    if(i==4)return surface;
    if(i==5)return distances;
    return check;
}
API int init(){return mint::reset();}
API int snapshot(){
    using namespace mint;
    using namespace mint::relief;
    float *p=surface;
    for(int i=0;i<=nr;i++){
        for(int j=nz;j>=0;j-=nz){
            const auto &v=point[id(i,j)];
            *p++=v.x.r;*p++=v.x.z;*p++=v.eq;
        }
    }
    for(int j=0;j<=nz;j++){
        const auto &v=point[id(nr,j)];
        *p++=v.x.r;*p++=v.x.z;*p++=v.eq;
        *p++=rim[j].p/max(.0001,rim[j].area);
        for(double x:reliefDepth[j])*p++=x;
    }
    return int(p-surface);
}
// History arguments for the extra shading quadrature. Store every
// converged increment, including adaptive steps between display frames.
API int layer(){
    using namespace mint;
    float *p=surface;
    for(int i=0;i<nr;i++){
        const auto &a=point[at(i)],&b=point[at(i+1)];
        const auto &u=relief::patch[i];
        *p++=a.x.r;*p++=b.x.r;
        *p++=H-ram-a.x.z;*p++=H-ram-b.x.z;
        *p++=u.prev;*p++=u.hard;
        *p++=a.x.r-prev[at(i)].r;*p++=b.x.r-prev[at(i+1)].r;
    }
    return int(p-surface);
}
API double position(){return mint::oldRam;}
API int solve(double dt,double target,double k,double unlock,int steps,int allow,double cap){
    using namespace mint;
    prepare(dt,target,k,unlock);
    const int status=advance(steps);
    auto a=report+64;
    a[0]=ram;a[1]=balance.F;a[2]=balance.e2;a[3]=balance.drift;a[4]=balance.strain;
    a[5]=balance.collar;a[6]=balance.jacMin;a[7]=balance.err;a[8]=iterations;a[9]=trialSteps;
    a[10]=damping;a[11]=searches;a[12]=failAt;a[13]=gradRam;a[14]=fluidSolves;
    a[15]=slope;a[16]=signal;a[17]=maxShift;a[18]=stepOil;a[19]=reg;a[20]=balance.area;
    double motion=0.;
    for(int j=0;j<total;j++)motion=max(motion,(point[j].q-point[j].x).len2());
    a[21]=root(motion);
    if(status<0)return status;
    if(!allow&&(balance.e2>.17+balance.F*.000062||balance.strain>.008||balance.drift>.00001||motion>.000117))return -1;
    if(balance.e2>625||balance.strain>.08||balance.drift>.0002)return -5;
    if(k>0.&&balance.F>cap&&allow<2)return -9;
    if(!assemble<false,true>())return -8;
    commit();
    return iterations;
}

// Small constitutive and kinematic specimens for the regression suite.
API double *coupon(double r,double z,double t,double c,double s,double a){
    using namespace mint;
    Geometry y;
    if(!y.compute({c*r,-s*z,s*r,c*z,t}))return nullptr;
    auto result=update<true>(y.dev,{});
    check[0]=y.dev.x;check[1]=y.dev.y;check[2]=y.dev.z;
    check[3]=y.det*y.f.t;
    check[4]=result.stress;check[5]=result.increment;
    check[6]=result.energy;check[7]=result.work;check[8]=flow(result.next.acc);
    check[9]=result.next.plastic.norm();
    const F test={.38,.41,-.24,.59,-.43};
    auto v=y.diff(test);
    const auto b=y.hessian(test,test,v,v,test.dJ(test));
    const double eps=1.e-6;
    Geometry x1,x2;
    auto at=[&](double e){
        const auto &f=y.f;
        return F{f.a+e*test.a,f.b+e*test.b,f.c+e*test.c,f.d+e*test.d,f.t+e*test.t};
    };
    x1.compute(at(-eps));x2.compute(at(eps));
    check[10]=((x2.dev-x1.dev)*(.5/eps)-v.B).norm();
    check[11]=((x2.diff(test).B-x1.diff(test).B)*(.5/eps)-b).norm();
    const auto old=result.next;
    const V direction={.61,-.142,-.317};
    auto state=update<true>(y.dev+direction*a,old);
    const V diff=state.tangent.apply(direction);
    const V lo=update<false>(y.dev+direction*(a-eps),old).S;
    const V hi=update<false>(y.dev+direction*(a+eps),old).S;
    check[12]=((hi-lo)*(.5/eps)-diff).norm()/max(1.,diff.norm());
    check[13]=state.next.acc;check[14]=state.work;
    return check;
}
