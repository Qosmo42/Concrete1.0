#pragma once
#include "metal-law.h"
#include "metal-band.h"
namespace rolling{
using namespace metal;
constexpr int Amax=40,Smax=36,Nmax=(Amax+2)*Smax,Dmax=3*Nmax,Imax=4*Amax*Smax,Cmax=(Amax*3+1)*(Smax*3+1);
static int A,S,N,D,sweep,samples,axialSub;
static double length,wall,height,outer,stop,rollRadius,span,stopper,materialDensity,width;
static double mass,area0,totalVolume;
static J2 copper;
static double frictionBed,frictionTool;
static double toolX,gap,oil,roll,rollSpeed,advance,dx,dt,pressureLimit,driveK,elapsed;
static double peak,last,inWork,travelWork,loss,turnLoss,bedLoss,slideLoss,heatWork,dampingWork,toolEnergy;
static double gravity=9810.,inertia,drag,softening,skidN,Kpad,muS,dtMax;
static bool plate;
static int pass;
struct Control{
    V x0,x,v,du;
    double mass,yield,weight,wear,wearBed,gauge,stress;
};
static Control p[Nmax];
static Band<Dmax,9*Smax+2> K;
static V rhs[Dmax],coupling[Dmax];
static float trace[4*Cmax],stats[161],pose[8*Nmax],report[256];
static int traces;
inline double sign(double x){return x<0.?-1.:1.;}
inline V mirror(V v,double s){v.z*=s;return v;}
struct Basis{
    int id[9];
    double f[9],sg[9];
    inline V accum(const double *m,bool start=false)const{
        V v={};
        for(int j=0;j<9;j++){
            const auto &q=p[id[j]];
            v+=mirror(start?q.x0:q.x+q.du,sg[j])*m[j];
        }
        return v;
    }
    inline V difference()const{
        V v={};
        for(int j=0;j<9;j++)v+=mirror(p[id[j]].du,sg[j])*f[j];
        return v;
    }
};
constexpr int levels=5;
struct Location:Basis{
    double x[9],s[9],xx[9],xs[9],ss[9];
    double area,gauge,curvature;
    State layers[levels];
};
static Location quadrature[Imax];
struct Pad:Basis{
    V anchor,old,point,now,tool,base;
    double area,t,t0,oldT,u,v;
    int i,j;
};
static Pad pads[Cmax];
static int nQ,nPad,nx,ns;

struct Flow{
    double volume,force,support,area,pmax,horizontal,spin,side,touch,slip,bedSlip,sliding,toolNormal,stick;
    double maxPen,nose,bed,elastic,stored,kinetic,potential,plastic,impact;
    double selfPenalty,spring,work,peakP,high,stretch,buckle,dissipation,rate;
    double error,shift,slack,clampX,clampN,rebound;
    double minJ,maxJ,maxY,minY,peakM,strain,shaft,skid,heat;
    V spot,hot;
    int count,ended,turns,contact,under,intersections;
};
static Flow flow;

inline void reset(){
    gap=height;toolX=-span;roll=rollSpeed=oil=elapsed=0.;
    peak=last=inWork=travelWork=loss=turnLoss=bedLoss=slideLoss=heatWork=dampingWork=toolEnergy=0.;
    traces=pass=0;flow={};
    for(auto &u:stats)u=0.;
}
}
