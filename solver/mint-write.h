#pragma once
#include "mint-iterate.h"
namespace mint {
inline void commit(){
    for(auto &x:faceMap)x=0.f;
    relief::commit();
    maxMove=0.;
    double ke=0.;
    for(int j=0;j<total;j++){
        auto &a=point[j];
        const auto vel=(a.q-a.x)*(1./dt);
        const double m=.5*a.mass*inertia;
        angularLoss+=m*(vel-a.velocity).len2();
        ke+=m*vel.len2();
        a.velocity=vel;
        prev[j]=a.q-a.x;maxMove=max(maxMove,prev[j].len2());
        a.x=a.q;a.eq=0.;
        balance.barrel=max(balance.barrel,a.x.r);
    }
    maxMove=root(maxMove);
    for(int i=0;i<nr;i++)for(int j=0;j<nz;j++){
        auto &c=cells[nz*i+j];c.plastic=c.eq;
        for(int t=0;t<4;t++){
            c.old[t]=c.next[t];
            point[c.id[2*t]>>1].eq+=c.next[t].acc;
        }
    }
    for(int i=1;i<=nr;i++)for(int j=0;j<=nz;j++){
        point[id(i,j)].eq/=((i==nr?1:2)*(j==0||j==nz?1:2));
    }
    for(int j=1;j<nz;j++)point[id(0,j)].eq*=.5;
    const double F=balance.F;
    const double job=.5*(F+previousF)*(ram-oldRam);
    if(job<0.)returnWork-=job;
    inputWork+=job;
    bodyHeat+=balance.plastic;
    surfaceHeat+=balance.fluid;
    slidingLoss+=balance.topHeat+balance.bottomHeat+balance.wallHeat;
    lastSpeed=ram-oldRam;change=stepOil;
    const double speed=lastSpeed/dt;
    const double in=kOil&&!regulating?(oil-ram)*kOil:F;
    actualWork+=.5*(shaft+in)*lastSpeed;
    ramDrag+=kOil&&!regulating?dt*speed*speed*dashpot:0.;
    shaft=in;ramSpeed=kOil&&!regulating?speed:0.;
    previousF=F;oldRam=ram;crest=max(crest,F);
    compressed=kOil>0.;
    theta+=dt;history++;
    auto &b=balance;
    auto q=report;
    q[0]=theta;q[1]=F;q[2]=b.base;q[3]=b.area;q[4]=b.bottomArea;q[5]=b.collar;
    q[6]=b.sideArea;q[7]=b.nFace;q[8]=b.over;q[9]=b.closure;
    q[10]=b.volume;q[11]=b.elastic;q[12]=b.topElastic;q[13]=b.bottomElastic;q[14]=b.sideElastic;
    q[15]=inputWork;q[16]=returnWork;q[17]=bodyHeat;q[18]=surfaceHeat;q[19]=slidingLoss;
    q[20]=b.plastic;q[21]=b.fluid;q[22]=b.bottomHeat;q[23]=b.topHeat;q[24]=b.wallHeat;q[25]=b.eqMax;
    q[26]=weight*1.e6;q[27]=b.strain;q[28]=b.barrel;q[29]=b.topSlip;q[30]=b.peakStress;
    q[31]=b.sideOut;q[32]=b.peak;q[33]=ram;q[34]=b.fill;q[35]=b.land;q[36]=b.voidVolume;
    q[37]=b.relief;q[38]=b.shear;q[39]=b.stick;q[40]=b.tipX;q[41]=b.tipZ;
    q[42]=b.bendingX;q[43]=b.bendingZ;q[44]=b.cold;q[45]=b.nWall;q[46]=initialV;
    q[47]=b.nBase;q[48]=point[at(nr)].x.r;q[49]=point[at(0)].x.z;
    q[50]=iterations;q[51]=trialSteps;q[52]=damping;q[53]=b.e2;q[54]=b.drift;
    q[55]=gradRam;q[56]=maxMove;q[57]=crest;q[58]=dt;q[59]=b.jacMin;
    q[60]=fluidSolves;q[61]=b.err;q[62]=speed;q[63]=in;
    q[88]=ke;q[89]=angularLoss;q[90]=ramDrag;q[91]=actualWork;
}
}
