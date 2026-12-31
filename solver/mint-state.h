#pragma once
#include "metal-band.h"
#include "metal-law.h"

// Cold coining. Millimetres, N, MPa, N mm, seconds.
// Axisymmetric solid with a non-axisymmetric die contact layer.
namespace mint {
using namespace solid;
using metal::logarithm;
constexpr int NR=62,NZ=22,nodes=(NR+1)*(NZ+1),dofs=2*nodes,band=2*NZ+5;
constexpr int N=NR*NZ,capacity=583200,size=1792,pressureN=144;
static int nr,nz,total,nd,width,side,micro,dots;
static double input[96],check[160];
static float report[128],surface[4*nodes+4096],faceMap[pressureN*pressureN];
static unsigned char die[size*size];
static unsigned char distances[(size/2)*(size/2)];
static double R,H,Rdie,rootRadius,lip,depth,travel,bore,base,maskRadius;
static double bulk,mu,Y,hardening,exponent,initial,Cp,E,nu,heat,conductivity,rho;
static double pressureK,fixture,foundation,slideK,teeth,platenGrip,roughBase,sleeveFriction;
static double hourglass,lipRigidity,pinLimit,packing,formFactor;
static double pistonMass,inertia,dashpot,ramSpeed,angularLoss,ramDrag,ramEnergy,actualWork,shaft;
static double ram,oldRam,oil,rated,kOil,dt,loading;
static double inputWork,returnWork,heatLoss,boundaryWork,initialV,weight,theta;
static double bodyHeat,surfaceHeat,storedSkin,slidingLoss,oilWork,previousF,crest;
static int history,iterations,trialSteps,failAt,fluidSolves;
static bool regulating;
struct Point{
    double r,z;
    inline Point operator+(Point b)const{return {r+b.r,z+b.z};}
    inline Point operator-(Point b)const{return {r-b.r,z-b.z};}
    inline Point operator*(double c)const{return {r*c,z*c};}
    inline void operator+=(Point b){r+=b.r;z+=b.z;}
    inline double len2()const{return r*r+z*z;}
};
struct Stop{
    double s,dist,p,wear;
};
struct Site{
    Point start,x,q,velocity;
    Stop base,stamp,collar;
    double mass,eq,temperature;
};
struct Material{
    V plastic;
    double acc;
};
struct Quad{
    int id[8];
    Point gradient[4][4];
    double hoop[4][4],weight[4];
    Material old[4],next[4];
    double volume,eq,stress,work,tension,plastic;
};
struct Balance{
    double volume,elastic,plastic,stored,copper,fluid,friction,wallHeat,topHeat,bottomHeat,topSlip,bottomSlip;
    double peak,over,e2,err,maxStep,jacMin,strain,eqMax,barrel,activeHeight;
    double reaction,normal,base,collar,area,bottomArea,sideArea,stampArea,volumeLost,relief,hold;
    double feed,loss,contact,topElastic,bottomElastic,sideElastic;
    double F,K,punch,bendingX,bendingZ,shear,frictionRise,cold,hot,grain,fill,voidVolume,land;
    double maxGap,closure,peakStress,spread,mean,drift,punchDepth,dieSlip;
    double sideOut,tipX,tipZ,join,pressureDrop,topLost,lift,ramSpring;
    int nFace,nWall,nBase,stick,waste;
};
static Balance balance;
static Site point[nodes];
static Quad cells[N];
static metal::Band<dofs,band> matrix;
static double residual[dofs],load[dofs],delta[dofs],u[dofs],v[dofs],guess[dofs];
static double gradRam,rigidity,gapResidual,relax;
inline int id(int i,int j){return i*(nz+1)+j;}
inline int at(int i){return id(i,nz);}
inline double sign(double x){return x<0.?-1.:1.;}
inline double power(double x,double n){
    return root(x)*metal::growth((n-.5)*logarithm(x));
}
}
