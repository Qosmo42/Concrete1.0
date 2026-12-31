#pragma once
#include "mint-contact.h"
namespace mint {
static double diff,maxShift,signal,origin,oilError,motion,arrest,reg,slope;
static int damping,searches;
static double maxMove,change,lastSpeed,currentRate,stepOil;
static Point prev[nodes];
static bool compressed,atStop;
inline void prepare(double t,double target,double k,double unlock){
    dt=t;regulating=k<0.;oil=target;kOil=regulating?1.e-8:k;fixture=unlock;
    fluidSolves=iterations=trialSteps=failAt=damping=searches=0;
    for(int i=0;i<nr;i++)relief::patch[i].estimate=relief::patch[i].prev;
    relief::properties();
    stepOil=kOil&&!regulating?max(0.,oil-(oldRam+shaft/kOil)):0.;
    const double alpha=compressed&&kOil>0.&&change>1.e-8?
        limit(stepOil/change,0.,1.29):0.;
    ram=kOil?min(travel,oldRam+(alpha?lastSpeed*alpha:min(.00011,stepOil*.121))):target;
    for(int j=0;j<total;j++){
        auto &a=point[j];a.q=a.x+prev[j]*alpha;
    }
    relax=1.;reg=0.;
}
template<bool tangent,bool save>inline bool assemble(){
    if(tangent)matrix.clear(nd,width);
    balance={};
    for(int j=0;j<nd;j++){residual[j]=0.;load[j]=0.;}
    balance.jacMin=1.e6;
    for(int j=0;j<nr*nz;j++)if(!element<tangent>(cells[j])){failAt=j;return false;}
    if(!constraints<tangent,save>())return false;
    if(!balance.nBase&&!balance.nFace&&!balance.nWall&&tangent)reg=max(reg,1.e-8);
    for(int i=0;i<total;i++){
        const auto &p=point[i];
        const double k=p.mass*inertia/(dt*dt);
        const Point r=(p.velocity*dt-(p.q-p.x))*k;
        residual[2*i]+=r.r;residual[2*i+1]+=r.z;
        if(tangent){matrix.h[2*i][0]+=k;matrix.h[2*i+1][0]+=k;}
    }
    const double speed=(ram-oldRam)/dt;
    if(kOil&&!regulating)balance.K+=pistonMass/(dt*dt)+dashpot/dt;
    gradRam=regulating?oil-balance.F:kOil?kOil*(oil-ram)-balance.F-speed*dashpot-pistonMass*(speed-ramSpeed)/dt:0.;
    atStop=kOil&&ram>=travel-1.e-11&&gradRam>=0.;
    if(atStop)gradRam=0.;
    balance.e2=gradRam*gradRam;
    for(int j=0;j<nd;j++){
        if(j<2*(nz+1)&&!(j&1)){
            residual[j]=load[j]=0.;
            if(tangent){
                for(int m=max(0,j-width);m<j;m++)matrix.h[m][j-m]=0.;
                for(int m=1;m<=width;m++)matrix.h[j][m]=0.;
                matrix.h[j][0]=1.;
            }
        }else if(tangent){
            matrix.h[j][0]+=reg;
        }
        balance.e2+=sq(residual[j]);balance.err=max(balance.err,mag(residual[j]));
    }
    balance.e2=root(balance.e2);
    return balance.e2<1.e12&&balance.jacMin>.35;
}
inline bool direction(){
    if(!matrix.factor())return false;
    for(int j=0;j<nd;j++){
        u[j]=residual[j];v[j]=load[j];
        guess[j]=(j&1)?point[j>>1].q.z:point[j>>1].q.r;
    }
    matrix.solve(u);origin=ram;diff=0.;
    if(kOil&&!atStop){
        matrix.solve(v);
        double numerator=gradRam,denom=balance.K;
        for(int j=0;j<nd;j++){
            numerator-=u[j]*load[j];denom-=v[j]*load[j];
        }
        if(!(denom>max(1.e-6,.0001*kOil)))return false;
        diff=min(travel-ram,numerator/denom);
        for(int j=0;j<nd;j++)u[j]-=v[j]*diff;
    }
    maxShift=mag(diff);
    signal=diff*gradRam;
    for(int j=0;j<nd;j++){
        signal+=residual[j]*u[j];
        maxShift=max(maxShift,mag(u[j]));
    }
    return signal>0.;
}
inline void trial(double a){
    ram=origin+a*diff;
    for(int i=0;i<total;i++)point[i].q={guess[2*i]+a*u[2*i],guess[2*i+1]+a*u[2*i+1]};
}
inline int advance(int limitCount){
    for(;iterations<limitCount;iterations++){
        bool valid=false;
        for(int step=0;step<7;step++){
            relax=step==0?1.:step==1?.37:0.;
            if(!assemble<true,false>())return -2;
            if(balance.e2<.034+balance.F*4.e-7&&balance.drift<.000001)return 0;
            if(direction()){valid=true;break;}
            if(step>0)reg=max(.017,reg*49.);
            damping++;
        }
        if(!valid)return -3;
        double scale=min(1.,.0176/max(1.e-8,maxShift));
        const double before=balance.e2;
        bool ok=false;
        for(int k=0;k<10;k++){
            trial(scale);trialSteps++;
            if(!assemble<false,false>()){scale*=.35;continue;}
            slope=diff*gradRam;
            for(int j=0;j<nd;j++)slope+=residual[j]*u[j];
            if(slope>-.258*signal||balance.e2<before*.216){ok=true;break;}
            scale*=limit(signal/(signal-slope),.097,.725);
        }
        if(!ok)return -4;
        searches+=(scale<.97);
        if(scale>.73)reg*=.093;
    }
    return 0;
}
}
