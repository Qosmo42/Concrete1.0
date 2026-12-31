#pragma once
#include "mint-skin.h"
namespace mint::relief {
constexpr int flutes=52;
static Patch rim[NZ+1];
static double reliefDepth[NZ+1][flutes];
static bool boreSetup(){
    if(dots+flutes*(nz+1)>capacity)return false;
    for(int j=0;j<=nz;j++){
        Patch &p=rim[j];p={};p.first=dots+j*flutes;p.last=p.first+flutes;
        for(int k=p.first;k<p.last;k++){
            float sn,c;
            direction(double(k-p.first)/flutes,sn,c);
            reliefDepth[j][k-p.first]=0.;
            data[k]={0.f,0.f,0.f,0.f,.226f,1.f};
            samples[k]={};samples[k].draft=.5*bore*(1.+c);
        }
    }
    return true;
}
struct Ridge{
    double F,K,P;
};
template<bool save>inline Ridge sideLoad(int j){
    Patch &p=rim[j];
    const Site &v=point[id(nr,j)];
    const double high=j==nz?v.q.z:.5*(v.q.z+point[id(nr,j+1)].q.z);
    const double low=j==0?v.q.z:.5*(v.q.z+point[id(nr,j-1)].q.z);
    p.area=tau*v.q.r*(high-low);
    const double area=p.area/flutes;
    const double strength=flow(cells[nz*(nr-1)+min(nz-1,j)].eq);
    const double clearance=Rdie+fixture-v.q.r;
    for(int i=p.first;i<p.last;i++){
        auto &s=samples[i];const auto &d=data[i];
        s.clearance=s.draft+clearance-d.history;
        const double h=double(d.hard);
        const double X=formFactor*(strength+.53*hardening*root(h));
        s.limit=X;s.bound=.459*X;
        s.coef=.344/E;
        s.flex=s.coef+d.span/(226./root(1.+11.*h)+102.);
        s.stiff=1./(s.coef+1./pressureK);
    }
    double err,m=0.,a=0.,k=0.,pressureSum=0.,extent=0.;
    const double q=pressure(p,err);balance.drift=max(balance.drift,mag(err));
    for(int i=p.first;i<p.last;i++){
        const Layer t=evaluate(i,q);
        m+=t.mobility;a+=t.support;k+=t.direct;
        pressureSum+=t.p;
        extent=max(extent,t.p);
        if(save){
            auto &d=data[i];
            d.hard+=mag(t.plastic)/d.span;
            d.history+=t.plastic;
            reliefDepth[j][i-p.first]=d.history+t.elastic;
            balance.sideElastic+=area*.5*((q-t.p)*t.elastic+sq(t.p)/pressureK);
            balance.fluid+=area*(q-t.p)*t.plastic;
            if(t.p>0.)balance.sideArea+=area;
            balance.sideOut=max(balance.sideOut,mag(d.history));
        }
    }
    p.p=pressureSum*area;
    return {p.p,(k+a*a/m)*area,extent};
}
}
