#pragma once
#include "solid-math.h"
namespace metal {
using namespace solid;
// Used only with positive arguments. atanh series after exponent
// reduction; the reduced mantissa lies in [sqrt(1/2),sqrt(2)].
inline double logarithm(double x){
    using U=unsigned long long;
    union R{double d;U n;} a={max(1.e-22,x)};
    int e=int(a.n>>52)-1023;
    a.n=(a.n&0xfffffffffffffull)|(1023ull<<52);
    if(a.d>1.4142135623730951){a.d*=.5;++e;}
    const double s=(a.d-1.)/(a.d+1.),t=s*s;
    return e*.6931471805599453+2.*s*(1.+t*(1./3.+t*(1./5.+t*(1./7.+t*(1./9.+t*(1./11.+t/13.))))));
}
inline double growth(double a){
    const double z=a/16.,p=1.+z*(1.+z*(.5+z*(1./6.+z*(1./24.+z*(1./120.+z/720.)))));
    return sq(sq(sq(sq(p))));
}
struct State{
    V plastic;
    double total;
};
struct Response{
    V stress;
    Mat C;
    State next;
    double heat,stored,vm;
};
struct J2{
    double E,v,Y,K,n,B,low;
    double a,b,c,epsPlus,epsMinus,hydro,shear;
    inline void init(){
        a=E/(1.-v);b=E/(1.+v);c=.5*b;
        epsPlus=.5*a+B;epsMinus=1.5*b+B;
        low=law(.000034);
    }
    inline double law(double z)const{
        return K*root(z)*growth((n-.5)*logarithm(z));
    }
    inline double flow(double z)const{return Y+law(z+.000034)-low;}
    inline static double equivalent(V t){
        return root(max(0.,sq(t.x)+sq(t.y)-t.x*t.y+3.*sq(t.z)));
    }
    inline V C(V e)const{
        const double s=.5*a*(e.x+e.y),d=.5*b*(e.x-e.y);
        return {s+d,s-d,c*e.z};
    }
    inline V back(V e)const{
        return V{(e.x+e.y)+(e.x-e.y)/3.,(e.x+e.y)-(e.x-e.y)/3.,e.z/3.}*B;
    }
    // Plane-stress associated return with isotropic Ludwik hardening
    // and a linear Prager backstress. Voigt work uses engineering shear.
    // The mean and deviatoric principal directions diagonalize C A,
    // so only the scalar multiplier needs iteration, including reversal.
    inline Response integrate(V strain,const State &s,bool tangent=true)const{
        const V elastic=strain-s.plastic;
        V stress=C(elastic),trial=stress-back(s.plastic);
        const double plus=.5*(trial.x+trial.y),minus=.5*(trial.x-trial.y);
        const double f2=plus*plus,g2=3.*(minus*minus+sq(trial.z));
        const double q0=root(f2+g2),y0=s.total>0.?flow(s.total):Y;
        V dep={};
        double u=0.,q=q0,h=0.,r=1.,l=1.,hard=0.,d=0.;
        if(q0>y0+1.e-9){
            u=(q0-y0)/(y0*max(1.,(epsPlus*f2+epsMinus*g2)/(f2+g2)));
            double lower=0.,upper=max(.0001,2.*(q0-y0)/(epsPlus*y0));
            for(int it=0;it<14;it++){
                r=1./(1.+u*epsPlus);l=1./(1.+u*epsMinus);
                const double f=f2*r*r,g=g2*l*l;
                q=root(f+g);h=q*u;
                const double z=s.total+h+.000034;
                const double delta=law(z);hard=n*delta/z;
                const double err=q-Y-delta+low;
                d=(f*epsPlus*r+g*epsMinus*l)/q;
                if(mag(err)<1.e-7*Y)break;
                if(err>0.)lower=u;else upper=u;
                const double next=u+err/(d+hard*(q-u*d));
                u=next>lower&&next<upper?next:.5*(lower+upper);
            }
            const double t=.5*plus*r,k=1.5*minus*l;
            const V dev={t+k,t-k,3.*trial.z*l};
            dep=dev*u;stress-=C(dep);
        }
        Response result{};
        if(tangent){
            const double ap=.5*a*(1.-.5*u*a*r),bp=.5*b*(1.-1.5*u*b*l);
            result.C={{ap+bp,ap-bp,0.},{ap-bp,ap+bp,0.},{0.,0.,bp}};
            if(u>0.){
                const double t=.5*a*plus*r*r,k=1.5*b*minus*l*l;
                const V v={t+k,t-k,3.*c*trial.z*l*l};
                const double ss=(1.-u*hard)/(q*max(.00001,d+hard*(q-u*d)));
                result.C.addDyad(v,v*(-ss));
            }
        }
        result.next={s.plastic+dep,s.total+h};
        result.stress=stress;result.vm=equivalent(stress);
        result.stored=.5*(stress.dot(elastic-dep)+result.next.plastic.dot(back(result.next.plastic)));
        result.heat=.5*h*(q+y0);
        return result;
    }
};
}
