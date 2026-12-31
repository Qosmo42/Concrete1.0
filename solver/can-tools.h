#pragma once
#include "can-solve.h"
namespace soda {
struct Support{
    V n;
    double C,k,tw,shift;
    int side;
};
static Support stop[nv];
static double forceTop,forceBed,toolEnergy,slidingWork,defect;
static int nTop,nBed;
static double patch;
static constexpr double bevel=1.24;
inline double tool(V x,V &n){
    double a=x.x-offset,b=x.z,r=root(a*a+b*b);
    double y=gap-x.y+bevel,u=r-radius+bevel;
    if(u<=0&&y>=u){
        n=-ey;return y-bevel;
    }
    if(y<=0&&u>=y){
        n={a/r,0,b/r};return u-bevel;
    }
    double w=root(sq(y)+sq(u));
    n={a*u/(r*w),-y/w,b*u/(r*w)};
    return w-bevel;
}
inline void tools(double shift){
    ram::clear();
    for(int i=0;i<nv;i++){
        const Particle &p=node[i];const V x=p.x;
        Support &z=stop[i];
        z.side=-1;
        if(x.y>1.48&&x.y<gap-1.7)continue;
        bool top=x.y>gap*.5;
        double t=i<sectors?foot:i>=rows*sectors?lip:.5*p.thickness;
        V n=ey;
        double C=(top?tool(x,n):x.y)-t;
        double predict=C+n.dot(du[i]);
        const V travel=top?ey*shift:V{};
        const double old=C+n.dot(travel);
        // Both gaps are measured in the tool frame. The envelope of
        // a moving die in world coordinates is not a sticking contact.
        if(predict>1.e-8)continue;
        const double k=i<sectors||i>=rows*sectors?5550.:2680.;
        const V relative=du[i]-travel;
        const V tangent=relative-n*n.dot(relative);
        const double N=max(0.,-(.32*old+.68*predict)*k);
        // Regularized Coulomb traction. It vanishes as the normal load
        // vanishes, with a finite tangent at a sticking contact.
        const double twist=min(290.,friction*N/root(sq(.007)+tangent.norm2()));
        z={n,old,k,twist,shift,top?1:0};
        diagonal[i].addDyad(n,n*(k-twist));
        diagonal[i]+=I(twist);
        b[i]-=n*(k*old);
        lift[i]+=n*((k-twist)*n.y)+ey*twist;
        if(top)ram::add(i,n*((k-twist)*n.y)+ey*twist,k*old*n.y);
    }
}
// Once the piston has cleared the rim the only external constraint
// is the bed. The vertical rigid mode is now extremely soft relative to
// a single active contact. Solve that scalar unilateral problem exactly,
// including the weight and change in vertical momentum.
inline void seat(double inertia,double decay){
    if(ram::count)return;
    double load=.00981*mass,m=mass*inertia;
    for(int i=0;i<nv;i++)load+=node[i].mass*inertia*(du[i].y-node[i].v.y*decay);
    double z=-load/m;
    for(int pass=0;pass<24;pass++){
        double f=-load-z*m,k=m;
        for(int j=0;j<nv;j++){
            auto &p=node[j];
            if(p.x.y+du[j].y+z>foot+.001)continue;
            double d=p.x.y+du[j].y+z-(j<sectors?foot:.5*p.thickness);
            if(d>=0.)continue;
            const double s=j<sectors?5550.:2680.;
            f-=s*d;k+=s;
        }
        z+=f/k;
        if(mag(f)<1.e-7)break;
    }
    for(int j=0;j<nv;j++){
        auto &p=node[j];
        du[j].y+=z;
        double c=p.x.y-(j<sectors?foot:.5*p.thickness);
        if(c+du[j].y>=0.){
            stop[j].side=-1;
        }else{
            double k=j<sectors?5550.:2680.;
            stop[j]={ey,c,k,stop[j].side==0?stop[j].tw:0.,0.,0};
        }
    }
}
inline void pressures(double shift){
    forceTop=forceBed=defect=0.;
    nTop=nBed=0;patch=0.;
    for(int i=0;i<nv;i++){
        const Support &p=stop[i];
        if(p.side<0)continue;
        double dz=p.C+p.n.dot(du[i])-(p.side?p.n.y*shift:0.);
        defect=max(defect,-dz);
        double strength=max(0.,-dz*p.k);
        V rel=du[i]-(p.side?ey*shift:V{});
        V stick=rel-p.n*p.n.dot(rel);
        double twist=min(p.tw,friction*strength/max(.00001,stick.norm()));
        double load=strength*p.n.y-stick.y*twist;
        if(p.side){
            if(load<-.0001){
                // Project a compressed cylindrical section for the
                // rolled rim. Cut the contact strip off at the nodal
                // patch and include local plastic flattening.
                double r=i>=rows*sectors?lip:node[i].thickness*.5;
                double l=i>=rows*sectors?tau*lipRadius/sectors:root(node[i].area);
                double strip=2.*l*root(max(0.,-dz*(2.*r+dz)));
                double wide=i>=rows*sectors?strip:min(node[i].area,strip+.18*node[i].area*limit(-dz/.044));
                patch+=max(-load/Stress::flow(.04),wide*mag(p.n.y));
                auto &p0=node[i];
                V p1=p0.x-p.n*r;
                if(i>=sectors&&i<rows*sectors)p1+=du[i];
                measure[3*nTop]=p1.x;measure[3*nTop+1]=p1.z;measure[3*nTop+2]=-load;
                nTop++;
            }
            forceTop-=load;
        }else{
            if(load>.0001)nBed++;
            forceBed+=max(0.,load);
        }
        slidingWork+=stick.norm2()*twist;
        toolEnergy+=.5*strength*strength/p.k;
    }
}
}
