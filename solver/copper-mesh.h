#pragma once
#include "copper.h"
namespace rolling {
inline double cosine(double a){
    if(a<0.)a=-a;
    const double sign=a>.5*pi?-1.:1.;
    if(sign<0.)a=pi-a;
    const double x=-a*a;
    return sign*(1.+x*(.5+x*(1./24.+x*(1./720.+x*(1./40320.+x*(1./3628800.+x*(1./479001600.+x*(1./87178291200.+x/20922789888000.))))))));
}
static double angles[Smax+1],bias;
static double polar(int s,double w){
    return (angles[s]*(1.-w)+angles[s+1]*w)/pi;
}
struct Span{
    double b[3],d[3],dd[3];
    void calc(double u,double lo,double hi){
        dd[0]=lo;dd[2]=hi;dd[1]=-dd[0]-dd[2];
        d[0]=(u-1.)*dd[0];d[2]=u*dd[2];d[1]=-d[0]-d[2];
        b[0]=.5*(u-1.)*d[0];b[2]=.5*u*d[2];b[1]=1.-b[0]-b[2];
    }
    void set(double u,bool first=false,bool end=false){
        calc(u,first?2.:1.,end?2.:1.);
    }
    void circum(double u,int j){
        const double h=angles[j+1]-angles[j];
        calc(u,!j?1.:2.*h/(angles[j+1]-angles[j-1]),j==S-1?1.:2.*h/(angles[j+2]-angles[j]));
    }
};
static double eccentricity,phase;
static double gauge(double u,double v){
    const double f=4.*v*(1.-v);
    const double q=u*2.-1.;
    return wall*(1.+f*eccentricity*((phase+.5*q)*.517+.852*(v-.5)+1.36*(q*q-.37)));
}
static void prepare(Basis &a,int i,int j,const Span &l,const Span &r){
    for(int m=0;m<3;m++)for(int k=0;k<3;k++){
        const int t=3*m+k;
        int jj=j+k-1;
        a.sg[t]=1.;
        // The geometry, punch and support are symmetric in the x-y
        // plane. Mirror the ghost coefficients, NOT a row of hinges.
        if(jj<0||jj>=S){a.sg[t]=-1.;jj=jj<0?0:S-1;}
        a.id[t]=(i+m)*S+jj;a.f[t]=l.b[m]*r.b[k];
    }
}
static void initialize(){
    N=(A+2)*S;D=N*3;nQ=nPad=0;
    mass=area0=totalVolume=0.;
    // A nonuniform circumferential knot vector resolves the two
    // thinning hinges. Intersect circle tangents at adjacent knots.
    for(int i=0;i<=S;i++){
        const double x=pi*i/S;
        const double a=x<=pi*.5?x:pi-x;
        const double s=cosine(.5*pi-2.*a),c=cosine(2.*a);
        angles[i]=x+(x<=pi*.5?1.:-1.)*bias*s*(.185-.155*c);
    }
    for(int i=0;i<A+2;i++)for(int j=0;j<S;j++){
        auto &c=p[i*S+j];c={};
        const double x=length*(limit((i-.5)/A)-.5);
        const double a=.5*(angles[j]+angles[j+1]),ratio=cosine(.5*(angles[j+1]-angles[j]));
        c.x0=c.x={x,.5*(height-(height-wall)*cosine(a)/ratio),.5*(width-wall)*cosine(pi*.5-a)/ratio};
    }
    constexpr double gauss[2]={.21132486540518713,.78867513459481287};
    for(int i=0;i<A;i++)for(int j=0;j<S;j++){
        for(double u:gauss)for(double v:gauss){
            auto &a=quadrature[nQ++];a={};
            Span x,s;x.set(u,!i,i==A-1);s.circum(v,j);
            prepare(a,i,j,x,s);
            for(int m=0;m<3;m++)for(int k=0;k<3;k++){
                const int t=3*m+k;
                a.x[t]=x.d[m]*s.b[k];a.s[t]=x.b[m]*s.d[k];
                a.xx[t]=x.dd[m]*s.b[k];a.ss[t]=x.b[m]*s.dd[k];a.xs[t]=x.d[m]*s.d[k];
            }
            const V u0=a.accum(a.x,true),v0=a.accum(a.s,true);
            const double dx=u0.norm(),ds=v0.norm();
            for(int k=0;k<9;k++){
                a.x[k]/=dx;a.s[k]/=ds;
                a.xx[k]/=dx*dx;a.ss[k]/=ds*ds;a.xs[k]/=dx*ds;
            }
            a.curvature=-a.accum(a.ss,true).dot(u0.cross(v0).unit());
            a.area=.5*dx*ds; // 1/4 weight times both reflected sides
            a.gauge=gauge((i+u)/A,polar(j,v));
            const double volume=a.area*a.gauge;
            for(int k=0;k<9;k++)p[a.id[k]].mass+=a.f[k]*volume*materialDensity;
            area0+=a.area;totalVolume+=volume;
        }
    }
    mass=totalVolume*materialDensity;
    // A finer tensor grid integrates contact up to both free rims.
    nx=axialSub*A+1;ns=samples*S+1;
    for(int x=0;x<nx;x++)for(int s=0;s<ns;s++){
        const int i=min(A-1,x/axialSub),j=min(S-1,s/samples);
        const double t=x/double(axialSub),w=s/double(samples);
        auto &a=pads[nPad++];a={};
        Span l,r;l.set(t-i,i==0,i==A-1);r.circum(w-j,j);prepare(a,i,j,l,r);
        a.anchor=a.old=a.accum(a.f,true);a.u=t/A;a.v=polar(j,w-j);
        a.i=x;a.j=s;a.oldT=a.t0=a.t=gauge(a.u,a.v);
        const double L=length/(nx-1);
        double increment=angles[j+1]-angles[j];
        if(s&&s<ns-1&&s%samples==0)increment=.5*(angles[j+1]-angles[j-1]);
        const double M=.5*(height-wall)*increment/samples;
        a.area=2.*L*M*(x&&x<nx-1?1.:.5)*(s&&s<ns-1?1.:.5);
    }
    reset();
}
}
