#pragma once
#include "mint-rim.h"
namespace mint {
struct Slide{double f,k,loss,elastic,slip;};
template<bool save>inline Slide friction(Stop &s,double normal,double area,double coeff,double dx,double yield){
    if(normal<=0.||area<=0.){
        if(save){s.p=0.;s.s=0.;}
        return {};
    }
    const double k=slideK*area;
    const double trial=dx+s.s;
    const double cap=min(coeff*normal,pinLimit*yield*area);
    const double held=limit(trial,-cap/k,cap/k);
    const double slip=mag(trial-held);
    if(save){
        s.dist+=slip;s.wear+=slip*cap;s.p=normal;
        s.s=held;
    }
    return {k*held,slip>0.?0.:k,slip*cap,.5*k*sq(held),slip};
}
template<bool tangent,bool save>inline bool constraints(){
    balance.K=kOil;
    for(int i=0;i<=nr;i++){
        const int k=id(i,0);
        auto &a=point[k];
        const double hi=i==nr?a.q.r:.5*(a.q.r+point[id(i+1,0)].q.r);
        const double lo=i?.5*(a.q.r+point[id(i-1,0)].q.r):0.;
        const double area=pi*(hi*hi-lo*lo);
        const double gap=-a.q.z,P=foundation*max(gap,0.),normal=P*area;
        const auto s=friction<save>(a.base,normal,area,roughBase,a.q.r-a.x.r,
                                      flow(cells[nz*min(nr-1,i)].eq));
        if(gap>=-1.e-11){
            balance.base+=normal;balance.bottomArea+=area;
            balance.nBase++;balance.over=max(balance.over,gap);
            balance.bottomHeat+=s.loss;balance.bottomElastic+=.5*gap*normal+s.elastic;
            residual[2*k+1]+=normal;residual[2*k]-=s.f;
            if(tangent){
                matrix.h[2*k+1][0]+=foundation*area;
                matrix.h[2*k][0]+=s.k;
            }
        }
    }
    for(int j=0;j<=nz;j++){
        const int k=id(nr,j);
        auto &a=point[k];
        auto &patch=relief::rim[j];
        const auto side=relief::sideLoad<save>(j);
        const auto s=friction<save>(a.collar,side.F,patch.area,sleeveFriction,a.q.z-a.x.z,
                                      flow(cells[nz*(nr-1)+min(nz-1,j)].eq));
        if(side.F>0.){
            balance.collar+=side.F;balance.nWall++;
            balance.peak=max(balance.peak,side.P);
            balance.wallHeat+=s.loss;balance.sideElastic+=s.elastic;
            balance.shear+=s.f;
            residual[2*k]-=side.F;residual[2*k+1]-=s.f;
            if(tangent){matrix.h[2*k][0]+=side.K;matrix.h[2*k+1][0]+=s.k;}
        }
    }
    for(int i=0;i<nr;i++){
        relief::Contact v;
        auto &p=relief::patch[i];
        if(!relief::face<tangent>(i,v))return false;
        const Point dx=point[at(i)].q-point[at(i)].x,dy=point[at(i+1)].q-point[at(i+1)].x;
        const auto s=friction<save>(p.friction,v.normal,p.area,platenGrip,.5*(dx.r+dy.r),p.hard);
        if(v.normal<=0.)continue;
        balance.F+=v.normal;balance.area+=v.area;
        balance.topHeat+=s.loss;balance.topElastic+=s.elastic;
        balance.peak=max(balance.peak,v.maxP);
        balance.topSlip=max(balance.topSlip,s.slip);
        balance.nFace++;if(s.k>0.)balance.stick++;
        v.reaction[0]+=.5*s.f;v.reaction[2]+=.5*s.f;
        if(tangent){
            v.matrix[0][0]+=.25*s.k;v.matrix[2][0]+=.25*s.k;v.matrix[2][2]+=.25*s.k;
            balance.K+=v.matrix[4][4];
        }
        for(int j=0;j<4;j++){
            const int a=v.id[j];residual[a]-=v.reaction[j];
            if(tangent){
                load[a]+=v.matrix[4][j];
                for(int k=0;k<=j;k++)matrix.add(a,v.id[k],v.matrix[j][k]);
            }
        }
    }
    return true;
}
}
