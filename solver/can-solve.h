#pragma once
#include "can-law.h"
namespace soda {
// The ram adds one scalar degree of freedom. A single rank-one
// Schur complement eliminates it without assembling a dense top block.
// Downstroke corresponds to a negative change in plate height.
namespace ram {
    static int count,id[nv];
    static V h[nv];
    static double C,K,inv,y;
    static int solves;
    inline void clear(){count=0;C=K=inv=y=0.;}
    inline void add(int i,V q,double force){
        h[count]=q;id[count++]=i;
        C+=force;K+=q.y;
    }
    inline double dot(const V *x){
        double s=0;
        for(int i=0;i<count;i++)s+=h[i].dot(x[id[i]]);
        return s;
    }
    inline void pull(V *x,double t){
        for(int i=0;i<count;i++)x[id[i]]+=h[i]*t;
    }
    inline void scale(double target,double stiffness,double limitForce=0.){
        inv=K>0.&&stiffness>=0.?1./(K+stiffness):0.;
        y=inv>0.?inv*(C+target*stiffness-limitForce):target;
        pull(b,y);
    }
    inline double motion(){return y+inv*dot(du);}
    inline void action(const V *x,V *a){
        if(inv>0.)pull(a,-inv*dot(x));
    }
}
struct Contact{
    int id[4];double a[4];
    V axis;
    double k,damping;
};
constexpr int capacity=nv*12;
static Contact contacts[capacity];
static int nc;
static V residue[nv],direction[nv],tangent[nv],w[nv],aux[nv];
static Mat inverse[nv];
static int iterations;
static double residual,inertial;
inline void apply(const V *x,V *y){
    for(int i=0;i<nv;i++)y[i]=diagonal[i].apply(x[i]);
    for(int k=0;k<np;k++){
        const auto &p=links[k];
        y[p.i]+=p.m.apply(x[p.j]);
        y[p.j]+=p.m.reverse(x[p.i]);
    }
    for(int k=0;k<nc;k++){
        const Contact &q=contacts[k];
        V diff{};
        for(int j=0;j<4;j++)diff+=x[q.id[j]]*q.a[j];
        const V y0=q.axis*(q.axis.dot(diff)*q.k)+diff*q.damping;
        for(int j=0;j<4;j++)y[q.id[j]]+=y0*q.a[j];
    }
    ram::action(x,y);
    project(y);
}
inline double product(const V *a,const V *b){
    double dot=0.;
    for(int k=0;k<nv;k++)dot+=a[k].dot(b[k]);
    return dot;
}
static int nbr[nv][16],lower[nv];
inline void organize(){
    for(auto &n:lower)n=0;
    for(int j=0;j<np;j++){
        const Pair &p=links[j];nbr[p.j][lower[p.j]++]=j;
    }
}

inline void precondition(){
    // Block symmetric Gauss-Seidel is SPD even on a deformed, anisotropic
    // mesh. Project both sides onto the tangent spaces of the rolled rims.
    for(int i=0;i<nv;i++){
        V a=residue[i];
        for(int k=0;k<lower[i];k++){
            const Pair &l=links[nbr[i][k]];
            a-=l.m.reverse(w[l.i]);
        }
        w[i]=inverse[i].apply(a);
        aux[i]={};
    }
    for(int i=nv-1;i>=0;i--){
        w[i]-=inverse[i].apply(aux[i]);
        for(int k=0;k<lower[i];k++){
            const Pair &l=links[nbr[i][k]];
            aux[l.i]+=l.m.apply(w[i]);
        }
    }
    project(w);
}

// The vertical rigid translation is nearly a null mode of the shell.
// Deflate it explicitly so that the sum of the two contact reactions
// balances the weight, momentum and damping even on a short PCG solve.
static V lift[nv];
inline void solve(int maxit,double tolerance){
    project(b);
    for(int k=0;k<nv;k++)inverse[k]=diagonal[k];
    for(int k=0;k<nc;k++){
        const Contact &q=contacts[k];
        for(int j=0;j<4;j++){
            auto &m=inverse[q.id[j]];
            m.addDyad(q.axis,q.axis*(q.k*sq(q.a[j])));
            m+=I(q.damping*sq(q.a[j]));
        }
    }
    for(int i=0;i<nv;i++)inverse[i]=inverse[i].invert();
    if(ram::inv>0.)ram::pull(lift,-ram::inv*ram::K);
    project(lift);
    double den=0.;for(auto &v:lift)den+=v.y;
    project(du);
    apply(du,tangent);
    for(int i=0;i<nv;i++)residue[i]=b[i]-tangent[i];
    double dy=0.;for(auto &z:residue)dy+=z.y;dy/=den;
    for(int i=0;i<nv;i++){
        du[i].y+=dy;
        residue[i]-=lift[i]*dy;
    }
    double last=0.,first=0.;
    for(iterations=0;iterations<maxit;iterations++){
        precondition();
        double c=product(lift,w)/den;
        for(int i=0;i<nv;i++)w[i].y-=c;
        double rr=product(residue,w);
        if(!iterations)first=max(.0001,rr);
        residual=root(max(0.,rr/first));
        if(rr<1.e-12||rr<=first*tolerance*tolerance)break;
        double beta=iterations?rr/last:0.;
        for(int i=0;i<nv;i++)direction[i]=w[i]+direction[i]*beta;
        apply(direction,tangent);
        double mag=product(direction,tangent);
        if(!(mag>0.)){failure=3;break;}
        const double s=rr/mag;
        for(int i=0;i<nv;i++){
            du[i]+=direction[i]*s;residue[i]-=tangent[i]*s;
        }
        last=rr;
    }
}
}
