#pragma once
#include "mint-state.h"

namespace mint {
constexpr double root32=1.22474487139158905,a2=.7071067811865475,a6=.408248290463863;
constexpr V v1{1.,0.,0.};
inline double flow(double p){return Y+hardening*(power(p+initial,exponent)-power(initial,exponent));}
inline double antiderivative(double p,double y){
    const double a=hardening*power(initial,exponent);
    return (Y-a)*p+((p+initial)*(y-Y+a)-initial*a)/(1.+exponent);
}
struct Transition{
    Material next;
    V S;Mat tangent;
    double work,energy,stress,increment;
};
// Deviatoric logarithmic strain, in the mutually orthonormal basis
// [rr-zz, rr+zz-2tt, rz+zr]. Invariant under a superposed rotation.
template<bool tangent>inline Transition update(V strain,Material old){
    const V trial=(strain-old.plastic)*(2.*mu);
    const double t=trial.norm();
    const double equivalent=root32*t;
    const double y0=flow(old.acc);
    double current=y0,multiplier=0.,slope=0.;
    if(equivalent>y0){
        const double q=Y-hardening*power(initial,exponent);
        multiplier=(equivalent-y0)/(3.*mu);
        for(int i=0;i<7;i++){
            const double x=initial+old.acc+multiplier;
            const double g=hardening*power(x,exponent);
            current=q+g;slope=exponent*g/x;
            const double f=equivalent-3.*mu*multiplier-current;
            if(mag(f)<1.e-11*current)break;
            multiplier+=f/(3.*mu+slope);
        }
    }
    const double z=multiplier>0.?current/equivalent:1.;
    const V n=trial/max(1.e-19,t);
    Transition a={};
    a.S=trial*z;
    a.increment=multiplier;
    a.next={old.plastic+n*(root32*multiplier),old.acc+multiplier};
    a.stress=min(equivalent,current);
    a.work=multiplier>0.?antiderivative(a.next.acc,current)-antiderivative(old.acc,y0):0.;
    a.energy=a.S.norm2()/(4.*mu);
    if(tangent){
        a.tangent=I(2.*mu*z);
        if(multiplier>0.)a.tangent.addDyad(n,n*(2.*mu*(slope/(slope+3.*mu)-z)));
    }
    return a;
}
struct F{
    double a,b,c,d,t;
    inline double det()const{return a*d-b*c;}
    inline double dJ(F q)const{return q.a*d+a*q.d-b*q.c-q.b*c;}
    inline V invariant(F q)const{
        const double a0=a*q.a+c*q.c,b0=b*q.b+d*q.d;
        return {a0-b0,a0+b0,a*q.b+b*q.a+c*q.d+d*q.c};
    }
};
struct Geometry{
    F f;
    double det,inv,invT,m,r,s,p;
    double function,first,second;
    V dev;
    inline bool compute(F v){
        f=v;det=v.det();
        if(!(det>.55&&det<1.7&&f.t>.67&&f.t<1.65))return false;
        inv=1./det;invT=1./f.t;
        const V h=f.invariant(f);m=.5*h.y;
        r=.5*h.x/m;s=.5*h.z/m;
        p=r*r+s*s;
        // atanh(sqrt(p))/sqrt(p) and its first two derivatives.
        if(p<.0016){
            function=1.+p*(1./3.+p*(.2+p*(1./7.+p/9.)));
            first=1./3.+p*(.4+p*(3./7.+p*(4./9.+p*5./11.)));
            second=.4+p*(6./7.+p*(12./9.+p*20./11.));
        }else{
            const double u=root(p),a=1./(1.-p);
            function=.5*logarithm((1.+u)/(1.-u))/u;
            first=.5*(a-function)/p;
            second=(.5*a*a-1.5*first)/p;
        }
        dev={a2*r*function,a6*(logarithm(det)-2.*logarithm(f.t)),a2*s*function};
        return true;
    }
    struct Variation{
        V B;
        double det,m,r,s,p,j;
    };
    inline Variation diff(F x)const{
        const V t=f.invariant(x);
        const double q=f.dJ(x);
        const double a=(t.x-r*t.y)/m,b=(t.z-s*t.y)/m,c=2.*(r*a+s*b);
        const V g={a2*(a*function+r*first*c),a6*(q*inv-2.*x.t*invT),
                   a2*(b*function+s*first*c)};
        return {g,q,t.y,a,b,c,q*f.t+det*x.t};
    }
    inline V hessian(F x,F y,const Variation &a,const Variation &b,double u)const{
        const V t=x.invariant(y);
        const double dr=(t.x-a.r*b.m-b.r*a.m-r*t.y)/m;
        const double ds=(t.z-a.s*b.m-b.s*a.m-s*t.y)/m;
        const double v=second*a.p*b.p+2.*first*(r*dr+s*ds+a.r*b.r+a.s*b.s);
        return {a2*(dr*function+first*(a.r*b.p+b.r*a.p)+v*r),
                a6*(u*inv-a.det*b.det*inv*inv+2.*x.t*y.t*invT*invT),
                a2*(ds*function+first*(a.s*b.p+b.s*a.p)+v*s)};
    }
};
}
