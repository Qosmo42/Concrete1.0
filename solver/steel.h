#pragma once
#include "common.h"

// Axisymmetric upsetting of an initially cylindrical billet.
// Meridional coordinates are radius r and height z. Material volumes
// travel with the mesh. Units: mm, N, s, MPa, degrees C, J.
namespace forge {
constexpr int nr=18,nz=48,nodes=(nr+1)*(nz+1),ne=nr*nz;
#if defined(PRESS_RING)
constexpr int capacity=nr+32;
#else
constexpr int capacity=nr+8;
#endif
constexpr double tau=6.2831853071795864769,PI=tau*.5,invRoot3=.577350269189625765;
constexpr int nd=34,ld=16,dieNodes=nd*ld;
constexpr double room=24.,airFilm=.000012,epsilon=.866,boltz=5.670374419e-14;
constexpr double cp=650.,rho=7.63e-6,conductivity=.0273;
struct RZ{
    double r,z;
    inline RZ operator+(RZ b)const{return {r+b.r,z+b.z};}
    inline RZ operator-(RZ b)const{return {r-b.r,z-b.z};}
    inline RZ operator*(double a)const{return {r*a,z*a};}
    inline double dot(RZ b)const{return r*b.r+z*b.z;}
    inline double cross(RZ b)const{return r*b.z-z*b.r;}
    inline double length()const{return __builtin_sqrt(r*r+z*z);}
};
struct Vertex{
    RZ x;
    double temperature,capacity,flux,volume;
};
struct Bin{
    double temperature,capacity,flux;
};
struct Cell{
    double volume,plastic,rate,flow,work,heat;
};
struct Line{double temperature,exponent,coefficient;};
struct Output{float r,z,temperature,strain;};
static Vertex point[nodes];
static Cell cell[ne];
static Output field[nodes];
static Bin die[2][dieNodes];
static float dieTemp[nd*2];
static float stats[64];
static double traction[2][capacity],sliding[2][capacity];
static double initialH,initialR,h,radius,volume,weight,friction,carbon,initialTemp,initialDie;
static double initialBore=0;
static double originalEnergy,lossAir,lossDie,inputHeat,ambientFlow;
static double HTC,velocity,load,deformation,shearLoss,strainPeak,meanStress,meanRate;
static double predicted,indexRate,initialVolume,projection,danger,merit,forceResidual,maxHeatError;
static double peakTemp,minTemp,meanTemp,minimumJac,elastic,rootMean;
static double lastVelocity=0;
static int runs,iteration;
inline int idx(int i,int j){return j*(nr+1)+i;}
inline double sq(double x){return x*x;}
inline double bounded(double x,double a=0,double b=1){return min(b,max(a,x));}
inline double ramp(double x,double lo,double hi){x=bounded((x-lo)/(hi-lo));return x*x*(3.-2.*x);}
inline double fourth(double x){return sq(x*x);}
inline double magnitude(double x){return __builtin_fabs(x);}
inline double inverse(double x){return 1./max(x,1.e-15);}

// The freestanding target has no libm. Reduce the arguments before
// evaluating the short polynomials. Input ranges are limited by the law.
constexpr double log2=0.69314718055994530942;
inline double ln(double x){
    union{double x;unsigned long long i;} d={x};
    int e=int(d.i>>52)-1023;
    d.i=(d.i&0x000fffffffffffffull)|0x3ff0000000000000ull;
    if(d.x>1.414213562373095){d.x*=.5;e++;}
    double y=(d.x-1.)/(d.x+1.),s=y*y;
    return e*log2+2.*y*(1.+s*(1./3.+s*(1./5.+s*(1./7.+s*(1./9.+s*(1./11.+s/13.))))));
}
inline double ex(double y){
    int n=int(y/log2+(y<0?-.5:.5));
    double x=y-n*log2;
    union{unsigned long long i;double x;} d={(unsigned long long)(n+1023)<<52};
    return d.x*(1.+x*(1.+.5*x*(1.+x/3.*(1.+x/4.*(1.+x/5.*(1.+x/6.*(1.+x/7.*(1.+x/8.*(1.+x/9.)))))))));
}
inline double power(double x,double y){return ex(ln(x)*y);}
inline double wedge(RZ a,RZ b,RZ c){
    return PI/3.*(a.r+b.r+c.r)*(b-a).cross(c-a);
}
inline double ring(int k){
    RZ a=point[k].x,b=point[k+1].x,c=point[k+nr+2].x,d=point[k+nr+1].x;
    return wedge(a,b,c)+wedge(a,c,d);
}
// Shida compressive flow stress, cf. Bordonaro et al. (2018), eq. 1.
// The kgf/mm^2 form here is uniaxial; no plane-strain multiplier.
// 0.70 limits the strain dependence, but not the measured strain or heat.
// Near zero, a short prestrain and a differentiable rate regularization
// supply a finite initial yield stress for the elastic contact predictor.
inline Line strength(double temp,double strain){
    const double t=(bounded(temp,700.,1200.)+273.15)*.001,c=carbon;
    double tx=t,limit=.95*(c+.41)/(c+.32),q=1.;
    double m=(.126-.019*c)*t+.075*c-.05;
    if(t<limit){
        tx=limit;
        q=30.*(c+.9)*sq(t-.95*(c+.49)/(c+.42))+(c+.06)/(c+.09);
        m=(.081*c-.154)*t-.019*c+.207+.027/(c+.32);
    }
    const double u=bounded(strain,.009,.70)*5.;
    const double f=1.3*power(u,.41-.07*c)-.3*u;
    return {temp,m,.28*9.80665*q*ex(5./tx-.01/(c+.05))*f};
}
inline double law(Line q,double rate){
    return q.coefficient*power(bounded(rate,.0001,100.)*.1,q.exponent);
}
}
