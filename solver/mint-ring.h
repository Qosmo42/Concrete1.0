#pragma once
#include "mint-write.h"
#include "normal-modes.h"

namespace mint::ring {
constexpr int dimensions=87;
static elasticModes::Dense<dimensions> modes;
static float out[192];
struct Shape{
    V u,radial,vertical;
    V normal,shear;double trace;
    void set(int m,double r){
        normal={radial.x,(u.x+m*u.y)/r,vertical.z};
        shear={radial.y-(m*u.x+u.y)/r,vertical.x+radial.z,vertical.y-m*u.z/r};
        trace=normal.x+normal.y+normal.z;
    }
};
// Circumferential Fourier harmonics. U and W multiply cos(m theta),
// V multiplies sin(m theta). Pair U,V powers to remove the singularity
// on the axis. Include through-thickness motion and rotary inertia.
inline int shape(double r,double z,int m,Shape *table,int order){
    const double a=r/R,h=(z*2./H)-1.;
    double p[21],v[7];p[0]=v[0]=1.;
    for(int i=1;i<=20;i++)p[i]=p[i-1]*a;
    for(int i=1;i<=6;i++)v[i]=v[i-1]*h;
    int n=0;
    for(int part=m?0:1;part<3;part++){
        const V dir=part==2?ez:!m?ex:part==0?ex-ey:ex+ey;
        for(int i=0;i<order;i++){
            int k=m+(part==0?-1:part==1?1:0)+i*2;
            for(int j=0;j<5;j++){
                auto &b=table[n++];
                b.u=dir*(p[k]*v[j]);
                b.radial=b.u*(k/r);
                b.vertical=j?dir*(j*p[k]*v[j-1]*2./H):V{};
                b.set(m,r);
            }
        }
    }
    return n;
}
static int coin(int m,double contact,int order,int offset,int count){
    Shape a[dimensions],force[dimensions],mic[dimensions];
    const auto src=point[at(nr)].x;
    const int n=shape(src.r,src.z,m,force,order);
    shape(src.r*.79,src.z,m,mic,order);
    auto &K=modes.K,&M=modes.M;
    modes.clear(n);
    for(int j=0;j<nz*nr;j++){
        const auto &c=cells[j];
        for(int k=0;k<4;k++){
            const double u=.5+(k&2?1.:-1.)*.28867513459481287;
            const double v=.5+(k&1?1.:-1.)*.28867513459481287;
            const double q[]={(1.-u)*(1.-v),(1.-u)*v,u*(1.-v),u*v};
            Point p={};
            F x={};
            for(int i=0;i<4;i++){
                const auto t=point[c.id[2*i]>>1].x;
                p+=t*q[i];
                const auto g=c.gradient[k][i];
                x.a+=t.r*g.r;x.b+=t.r*g.z;x.c+=t.z*g.r;x.d+=t.z*g.z;
                x.t+=c.hoop[k][i]*t.r;
            }
            const double weight=(m?.5:1.)*c.weight[k],vol=weight*x.t*x.det();
            shape(p.r,p.z,m,a,order);
            const double l=vol*(bulk-2.*mu/3.),s=vol*mu;
            for(int i=0;i<n;i++){
                const auto &b=a[i];
                for(int j=0;j<=i;j++){
                    const auto &f=a[j];
                    M[i][j]+=b.u.dot(f.u)*weight*rho;
                    K[i][j]+=l*b.trace*f.trace+s*(2.*b.normal.dot(f.normal)+b.shear.dot(f.shear));
                }
            }
        }
    }
    if(contact>0.)for(int i=0;i<nr;i++){
        const auto v=point[id(i,0)].x,w=point[id(i+1,0)].x;
        const double k=contact*(m?.5:1.)*pi*(w.r*w.r-v.r*v.r);
        shape((v.r+w.r)*.5,(v.z+w.z)*.5,m,a,order);
        for(int x=0;x<n;x++)for(int y=0;y<=x;y++)K[x][y]+=a[x].u.z*a[y].u.z*k;
    }
    if(!modes.solve())return offset;
    const int maxModes=min(n,count+2);
    for(int j=0;j<maxModes&&count>0;j++){
        int i=modes.smallest();
        const double f=modes.hz(i);
        modes.drop(i);
        if(f<25.)continue;
        double s=0.,r=0.;
        for(int k=0;k<n;k++){
            s+=modes.Q[i][k]*force[k].u.z;
            r+=modes.Q[i][k]*(.813*mic[k].u.z+.187*mic[k].u.x);
        }
        out[offset++]=f;out[offset++]=weight*s*r;out[offset++]=m;
        count--;
    }
    return offset;
}

// The stepped steel punch has 28 Timoshenko beam elements. Integrate
// shear at the midpoint, use consistent inertia. Last section fixed
// in the holder. The present contact footprint supports all three DOF.
static int ramResponse(double area,double damping){
    constexpr int segments=28,n=3*segments;
    constexpr double young=211000.,shear=young/2.59,density=7.825e-9;
    constexpr int split[]={0,3,5,7,10,15,28};
    constexpr double y[]={0.,4.75,7.67,12.66,22.,38.6,96.7};
    constexpr double r[]={10.36,10.84,11.45,14.48,19.43,20.};
    modes.clear(n);
    auto &K=modes.K,&M=modes.M;
    double weight=0.;
    for(int k=0;k<6;k++){
        const double L=(y[k+1]-y[k])/(split[k+1]-split[k]);
        const double a=pi*r[k]*r[k],I=.25*r[k]*r[k]*a;
        const double db[]={0.,-1./L,0.,0.,1./L,0.};
        const double ds[]={-1./L,-.5,0.,1./L,-.5,0.};
        const double dl[]={0.,0.,-1./L,0.,0.,1./L};
        for(int j=split[k];j<split[k+1];j++){
            weight+=L*density*a;
            for(int i=0;i<6&&3*j+i<n;i++)for(int t=0;t<=i;t++){
                K[3*j+i][3*j+t]+=L*(db[i]*db[t]*young*I+ds[i]*ds[t]*.886*shear*a+dl[i]*dl[t]*young*a);
                if(i%3==t%3)M[3*j+i][3*j+t]+=L*density*(i%3==1?I:a)*(i==t?1./3.:1./6.);
            }
        }
    }
    K[0][0]+=area*slideK;
    K[1][1]+=area*area*damping/(4.*pi);
    K[2][2]+=area*damping;
    if(!modes.solve())return 0;
    int t=0;
    for(int j=0;j<13;j++){
        const int i=modes.smallest();
        const double *q=modes.Q[i];
        const double a=q[2]-.29*q[0]+3.5*q[1];
        const double b=.712*q[2]+.142*q[5]+.31*q[0]+.235*q[12]+1.16*q[1];
        out[t++]=modes.hz(i);
        out[t++]=a*b*weight;
        out[t++]=-1.f;
        modes.drop(i);
    }
    return t;
}
}
API float *voices(){return mint::ring::out;}
API int spectrum(int type,double area,double k,int order){
    if(type==-1)return mint::ring::ramResponse(area,k);
    if(order<1||order>5||type>6||type<0)return 0;
    return mint::ring::coin(type,k,order,0,6);
}
