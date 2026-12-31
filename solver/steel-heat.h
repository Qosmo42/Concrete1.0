#pragma once
#include "steel-flow.h"

namespace forge {
// Linear triangles on the current meridian, integrated with the hoop
// weight 2*pi*r. A pair stores one conductance: every transfer is added
// on one side and subtracted on the other. No artificial surface-to-core
// temperature fade. The lower and upper tools are distinct thermal stores.
constexpr double dieDr=1.35,dieDz=1.0,toolK=.038,toolCapacity=.00398;
struct Pair{int i,j;double conductance;};
static Pair pair[6*ne],toolPair[2*dieNodes];
static int nPair,nTool;
static double source[nodes],skin[nodes],toolHeat[2][nd],gain[2],lastFlux[2];
static double initialToolEnergy,initialBulk,computedHeat,atmosphere,surfaceLoss;
static int divisions;
inline double stored(int side){
    double total=0;
    for(auto &p:die[side])total+=p.temperature*p.capacity;
    return total;
}
inline double energy(){
    double sum=0;
    for(auto &p:point)sum+=p.capacity*p.temperature;
    return sum;
}
inline void thermalStart(){
    nTool=0;
    for(int j=0;j<ld;j++)for(int i=0;i<nd;i++){
        int k=i+nd*j;
        double r=i*dieDr;
        double a=PI*(sq(r+dieDr*.5)-sq(max(0.,r-dieDr*.5)));
        double dz=j?dieDz:dieDz*.5;
        for(int side=0;side<2;side++){
            die[side][k]={initialDie,toolCapacity*a*dz,0};
        }
        if(i+1<nd)toolPair[nTool++]={k,k+1,toolK*tau*(r+dieDr*.5)*dz/dieDr};
        if(j+1<ld)toolPair[nTool++]={k,k+nd,toolK*a/dieDz};
    }
    initialToolEnergy=stored(0)+stored(1);
    initialBulk=energy();
    gain[0]=gain[1]=0;
    computedHeat=lossAir=lossDie=inputHeat=maxHeatError=0;
}
inline void triangle(int i,int j,int k){
    RZ a=point[i].x,b=point[j].x,c=point[k].x;
    double jac=(b-a).cross(c-a);
    double q=PI*conductivity*(a.r+b.r+c.r)/(3.*max(1.e-7,jac));
    pair[nPair++]={i,j,(a-c).dot(b-c)*q};
    pair[nPair++]={i,k,(a-b).dot(c-b)*q};
    pair[nPair++]={j,k,(b-a).dot(c-a)*q};
}
inline void boundary(int i,int j){
    RZ a=point[i].x,b=point[j].x;
    double s=PI*(b.r+a.r)*(b-a).length();
    skin[i]+=s*.5;skin[j]+=s*.5;
}
inline int toolAt(double r){
    return min(nd-1,max(0,int(.5+r/dieDr)));
}
inline double workToHeat(double depth,double force){
    const double actual=depth*.001;
    const double correction=force/max(1.,load);
    double heat=0;
    for(int j=0;j<nz;j++)for(int i=0;i<nr;i++){
        const int k=idx(i,j),e=i+nr*j;
        Cell &c=cell[e];
        // Ninety percent of plastic power becomes local heating. The
        // rest stays as stored work. Do not include machine compliance.
        c.heat=.90*c.work*actual*correction;
        heat+=c.heat;
        const double q=c.heat/4.;
        source[k]+=q;source[k+1]+=q;source[k+nr+1]+=q;source[k+nr+2]+=q;
    }
    for(int side=0;side<2;side++)for(int i=0;i<foot[side];i++){
        const int k=edge(side,i),l=edge(side,i+1);
        const Contact &p=face[side][i];
        const double q=p.weight*p.shear*p.gap/velocity*actual*correction;
        heat+=q;
        source[k]+=.245*q;source[l]+=.245*q;
        int t=toolAt((point[k].x.r+point[l].x.r)*.5);
        toolHeat[side][t]+=.51*q;
    }
    return heat;
}
inline void exchange(int side,double load,double dt){
    if(side==1&&load<.001)return;
    for(int i=0;i<foot[side];i++){
        const int k=edge(side,i),l=edge(side,i+1);
        const double r1=point[k].x.r,r2=point[l].x.r;
        const double a=PI*(r2*r2-r1*r1);
        const double pressure=load*max(.001,traction[side][i])/max(1.,forge::load);
        double cond=.00061+HTC*__builtin_sqrt(bounded(pressure/77.));
        // The tool stations and billet rings slide relative to one another.
        // Distribute the same contact heat into both adjacent tool stations.
        for(int j=0;j<2;j++){
            Vertex &v=point[j?l:k];
            const double u=bounded((v.x.r*.55+(r1+r2)*.225)/dieDr,0.,nd-1.01);
            const int slot=int(u);
            const double b=u-slot;
            Bin &x=die[side][slot],&y=die[side][slot+1];
            const double dT=v.temperature-x.temperature*(1.-b)-y.temperature*b;
            const double heat=dT*cond*a*.5;
            x.flux+=heat*(1.-b);y.flux+=heat*b;v.flux-=heat;
            gain[side]+=heat*dt;lastFlux[side]+=heat*dt;
        }
    }
}
template<class T> inline void diffusion(T *p,const Pair *edges,int n){
    for(int k=0;k<n;k++){
        const Pair &e=edges[k];
        T &a=p[e.i],&b=p[e.j];
        const double power=e.conductance*(a.temperature-b.temperature);
        a.flux-=power;b.flux+=power;
    }
}
inline void thermal(double dt,double closure,double force,double mean){
    for(int i=0;i<nodes;i++){source[i]=0;skin[i]=0;}
    for(int i=0;i<2;i++)for(auto &v:toolHeat[i])v=0;
    if(closure>0&&velocity>0)inputHeat+=workToHeat(closure,mean);
    nPair=0;
    for(int j=0;j<nz;j++){
        for(int i=0;i<nr;i++){
            int k=idx(i,j);
            const int a=k,b=k+1,c=k+nr+2,d=k+nr+1;
            // A corner approaches a straight angle during rollover.
            // Use the diagonal with the larger smaller triangle.
            const RZ x=point[a].x,y=point[b].x,z=point[c].x,w=point[d].x;
            if(min((y-x).cross(z-x),(z-x).cross(w-x))>=min((y-x).cross(w-x),(z-y).cross(w-y))){
                triangle(a,b,c);triangle(a,c,d);
            }else{
                triangle(a,b,d);triangle(b,c,d);
            }
        }
        if(j>=foot[0]-innerContact[0]-nr&&(force<.001||j<nz+nr+innerContact[1]-foot[1]))
            boundary(idx(nr,j),idx(nr,j+1));
        if(initialBore>0.&&j>=innerContact[0]&&(force<.001||j<nz-innerContact[1]))
            boundary(idx(0,j),idx(0,j+1));
    }
    if(force<.001)for(int i=0;i<nr;i++)boundary(idx(i,nz),idx(i+1,nz));
    for(auto &p:point)p.flux=0;
    for(int i=0;i<nPair;i++){
        auto &e=pair[i];
        point[e.i].flux+=magnitude(e.conductance);
        point[e.j].flux+=magnitude(e.conductance);
    }
    double stiffness=0;
    for(auto &p:point)stiffness=max(stiffness,p.flux/p.capacity);
#if defined(PRESS_RING)
    // The bore can create much shorter edges than the solid blank.
    // Subcycle before the thermal time step exceeds the local limit.
    divisions=min(288,max(3,int(dt*stiffness*2.)+1));
#else
    divisions=min(45,max(3,int(dt*stiffness*2.)+1));
#endif
    double step=dt/divisions;
    lastFlux[0]=lastFlux[1]=0.;
    for(int k=0;k<divisions;k++){
        for(int i=0;i<nodes;i++){
            Vertex &p=point[i];
            const double t=p.temperature;
            const double ambient=skin[i]*(airFilm*(t-room)+epsilon*boltz*(fourth(t+273.15)-fourth(room+273.15)));
            p.flux=source[i]/dt-ambient;
            lossAir+=step*ambient;
        }
        diffusion(point,pair,nPair);
        for(int i=0;i<2;i++){
            for(auto &p:die[i])p.flux=0;
            for(int j=0;j<nd;j++)die[i][j].flux=toolHeat[i][j]/dt;
            diffusion(die[i],toolPair,nTool);
            exchange(i,force,step);
        }
        for(auto &p:point)p.temperature+=p.flux*step/p.capacity;
        for(auto &d:die)for(auto &p:d)p.temperature+=p.flux*step/p.capacity;
    }
    lossDie=gain[0]+gain[1];
    computedHeat=energy()-initialBulk+stored(0)+stored(1)-initialToolEnergy;
    const double error=computedHeat+lossAir-inputHeat;
    maxHeatError=max(maxHeatError,magnitude(error));
}
}
