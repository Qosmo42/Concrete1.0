#pragma once
#include "beam-rod.h"
namespace coil {
using namespace solid;
using namespace beam;
constexpr int MAX=272;
static Section X[MAX];
static Fiber fiber[MAX];
static Sparse<MAX> K;
static Twist rhs[MAX],B[MAX],sol[MAX];
static double ramK,press,depth,height,stop,r,mu,muSeat,gravity,dt,stored,loss,mass,elapsed;
static int N,step,segments;
static double input[MAX*20];
static float report[105],pose[MAX*16],trace[MAX*20];
struct Surface{
    double edge,width,arc,side;
    V radial,upright;
};
static Surface surf[MAX];
inline V read(const double *q){return {q[0],q[1],q[2]};}
struct Sample{
    Twist t;
    int i;
};
inline void begin(const int n,int m,double h,double radius,double bottom,double friction,double seat){
    N=n;segments=m;r=radius;stop=bottom;height=h;mu=friction;muSeat=seat;
    step=0;depth=0;elapsed=0;mass=0;gravity=9810.;
    for(int i=0;i<=N;i++){
        auto &x=X[i];
        const auto from=input+i*20;
        x={};x.ref=x.x=read(from);x.R=I(1.);x.tangent=read(from+3);x.base();
        const V a=x.tangent.unit(),b=a.cross(ey).unit(),c=b.cross(a);
        surf[i]={from[6],from[7],from[8],from[9],b,c};
    }
    for(int i=0;i<N;i++){
        const auto q=input+i*20;
        auto &a=X[i],&b=X[i+1];auto &f=fiber[i];f={};
        f.rest=b.ref-a.ref;
        f.up=f.rest.cross(ey).cross(f.rest).unit();
        f.shift=f.up*q[15];
        f.axial=q[10];f.shear=q[11];f.torsion=q[12];f.soft=q[13];f.hard=q[14];
        a.mass+=.5*q[16];b.mass+=.5*q[16];mass+=q[16];
        a.inertia+=.5*q[17];b.inertia+=.5*q[17];
    }
}
}
