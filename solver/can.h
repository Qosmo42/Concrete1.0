#pragma once
// Thin aluminum cans. Lengths mm, stresses MPa, forces N. A step's
// unknowns are the displacements of the shell, including both rigid rims.
#include "solid-math.h"
namespace soda {
using namespace solid;
constexpr double E=69000.,nu=.33,Y=293.,G=.5*E/(1.+nu),K=.5*E/(1.-nu);
constexpr double rho=.00271,eps=1.e-10;
constexpr int sectors=72,rows=46;
constexpr int nv=sectors*(rows+1),nf=2*sectors*rows,ne=nf*3/2+sectors;
constexpr int maxPair=nv*6;
constexpr double H=122.5,R=33.05,baseRadius=25.28,lipRadius=26.32,foot=.62,lip=.83;
inline int idx(int i,int j){return j*sectors+(i+sectors)%sectors;}
struct Particle{
    V x,v,ref;
    double mass,thickness,area;
};
struct Plane{
    double x,y;
};
struct Strain{
    double xx,yy,xy;
};
struct Face{
    int id[3],pair[3];
    Plane g[3];
    double area,thick,volume;
    V n;
    Strain plastic;
    double history,energy,eq,metric;
};
struct Edge{
    int a,b,c,d,l,r,pair[6];
    double k,length,yield,thick;
    double original,rest,angle,plastic,energy,turn;
};
struct Cap{
    V center,u,n,w;
    double r;
    int start;
};
struct Pair{
    int i,j;
    Mat m;
};
struct Out{float x,y,z,plastic;};
static Particle node[nv];
static V du[nv],b[nv],force[nv];
static Mat diagonal[nv];
static Pair links[maxPair];
static int np,na;
static Face face[nf];static Edge edge[ne];static Cap lid[2];
static Out out[nv];static float probes[128],measure[nv*3];
static double time,gap,offset,radius,friction;
static double membrane,bending,peakStress,peakAngle,volume,mass,area,plasticWork,bendWork;
struct Tap {
    V x;
    double work,velocity,release;
    int folds;
    inline void emit(V p,double a,double v,double power){
        x+=p*a;
        work+=a;
        velocity=max(velocity,v);
        release+=power;
        folds++;
    }
};
static Tap buckle,stretch;
static double wear[nv],hStep;
static int epoch;
static int failure;
}
