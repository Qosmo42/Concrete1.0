#pragma once
#include "copper-mesh.h"
namespace rolling{
// Natural strains of the midsurface and change of the normal
// curvature, including the rotation of the normal. No independent
// through-thickness rotations, constraints or stiffness at a free edge.
struct Section{
    int id[27];
    V e,k,m[27],b[27];
    double jac;
    inline bool prepare(const Location &a){
        const V x=a.accum(a.x),y=a.accum(a.s),n=x.cross(y);
        const double xx=x.norm2(),ss=y.norm2(),xy=x.dot(y);
        jac=n.norm();
        if(jac<.18||xx<.084||ss<.084||jac>6.)return false;
        const V normal=n/jac;
        const double ratio=1./root(xx*ss),r=xy*ratio,h=jac*ratio;
        e={.5*logarithm(xx),.5*logarithm(ss),arc(r,h)};
        const V ax=x/xx,ay=y/ss;
        const V g=(x*ss-y*xy)/(jac*jac),v=(y*xx-x*xy)/(jac*jac);
        const V X=a.accum(a.xx),Y=a.accum(a.ss),Z=a.accum(a.xs);
        const double X1=X.dot(g),Y1=Y.dot(g),Z1=Z.dot(g);
        const double X2=X.dot(v),Y2=Y.dot(v),Z2=Z.dot(v);
        const double fx=1./(xx*jac),fy=1./(ss*jac),fz=2.*ratio/jac;
        const double kx=-normal.dot(X)*fx,ky=-normal.dot(Y)*fy,q=-normal.dot(Z)*fz;
        k={kx,ky,(q-r*(kx+ky))/h};
        const double A=(r*k.z/h-kx-ky)/h;
        for(int j=0;j<9;j++){
            const double u=a.x[j],s=a.s[j];
            const double gradXX=(X1*u+X2*s-a.xx[j])*fx,gradSS=(Y1*u+Y2*s-a.ss[j])*fy;
            const double gradXS=(Z1*u+Z2*s-a.xs[j])*fz;
            for(int l=0;l<3;l++){
                const int i=3*j+l;
                const double mirror=l==2?a.sg[j]:1.;
                id[i]=a.id[j]*3+l;
                const double ex=u*ax[l],ey=s*ay[l];
                const double dr=(u*y[l]+s*x[l])*ratio-r*(ex+ey);
                m[i]=V{ex,ey,dr/h}*mirror;
                const double dj=g[l]*u+v[l]*s;
                const double a0=gradXX*normal[l]-kx*(2.*ex+dj);
                const double a1=gradSS*normal[l]-ky*(2.*ey+dj);
                const double a2=gradXS*normal[l]-q*(ex+ey+dj);
                b[i]=V{a0,a1,(a2-r*(a0+a1))/h+dr*A}*mirror;
            }
        }
        return true;
    }
};
inline V times(V x,V y){return {x.x*y.x,x.y*y.y,x.z*y.z};}
inline Mat right(Mat a,V d){return {a.u*d.x,a.v*d.y,a.w*d.z};}
inline Mat congruent(Mat a,V d){return {times(a.u,d)*d.x,times(a.v,d)*d.y,times(a.w,d)*d.z};}

struct Resultant{
    V F,M;
    Mat mm,mk,kk;
    double stored,plastic,vm,effective,maxP,change;
};
// Five Lobatto layers include both outer fibers exactly. Each layer
// has separate reverse-yield memory. Compress and unload the outside
// and inside of a fold independently.
static constexpr double abscissa[levels]={-1.,-.654653670707977,0.,.654653670707977,1.};
static constexpr double weights[levels]={.05,49./180.,16./45.,49./180.,.05};
template<bool save,bool tangent> inline void membrane(Location &a,const Section &q,Resultant &out){
    for(int j=0;j<levels;j++){
        const double z=.5*a.gauge*abscissa[j];
        const double ref=1.+z*a.curvature;
        const double w=a.area*a.gauge*weights[j]*ref;
        const double x=max(.18,1.+z*q.k.x),y=max(.18,1.+z*q.k.y);
        const V e=q.e+V{logarithm(x),logarithm(y/ref),z*q.k.z};
        const V d={z/x,z/y,z};
        State &past=a.layers[j];
        auto r=copper.integrate(e,past,tangent);
        const V t=r.stress*w;
        out.F+=t;out.M+=times(t,d);
        if(tangent){
            const Mat C=r.C.scaled(w);
            out.mm+=C;out.mk+=right(C,d);out.kk+=congruent(C,d);
        }
        out.change=max(out.change,r.next.total-past.total);
        if(save){
            past=r.next;
            out.effective+=w*past.total;
            out.maxP=max(out.maxP,past.total);
            out.stored+=w*r.stored;out.plastic+=w*r.heat;out.vm=max(out.vm,r.vm);
        }
    }
}

inline void addSym(int i,int j,double v,bool mirror=false){
    if(i<j)K.h[i][j-i]+=v;
    else K.h[j][i-j]+=mirror&&i==j?2.*v:v;
}
template<bool save,bool tangent>
static bool form(){
    if(save){
        for(int i=0;i<N;i++)p[i].weight=p[i].yield=p[i].gauge=p[i].stress=0.;
    }
    flow.minJ=1.e6;flow.maxJ=0.;
    for(int id=0;id<nQ;id++){
        auto &a=quadrature[id];
        Section q;if(!q.prepare(a))return false;
        Resultant r={};
        membrane<save,tangent>(a,q,r);
        flow.rate=max(flow.rate,r.change);
        if(save){
            flow.elastic+=r.stored;flow.plastic+=r.plastic;
            flow.strain=max(flow.strain,r.maxP);
            flow.peakM=max(flow.peakM,r.vm);
            flow.stretch+=r.effective;
            flow.minJ=min(flow.minJ,q.jac);flow.maxJ=max(flow.maxJ,q.jac);
            flow.volume+=a.area*q.jac*(a.gauge/q.jac);
            for(int i=0;i<9;i++){
                auto &v=p[a.id[i]];
                const double w=a.f[i]*a.area*a.gauge;
                v.weight+=w;v.yield+=r.effective*a.f[i];v.gauge+=w*a.gauge/q.jac;
                v.stress+=w*r.vm;
            }
        }
        for(int i=0;i<27;i++){
            const int k=q.id[i];
            rhs[k].x-=q.m[i].dot(r.F)+q.b[i].dot(r.M);
            if(tangent){
                const V l=r.mm.apply(q.m[i])+r.mk.apply(q.b[i]),d=r.mk.reverse(q.m[i])+r.kk.apply(q.b[i]);
                for(int j=0;j<=i;j++)addSym(k,q.id[j],q.m[j].dot(l)+q.b[j].dot(d),j!=i);
            }
        }
    }
    if(save)for(int i=0;i<N;i++){
        auto &v=p[i];v.yield/=v.weight;v.gauge/=v.weight;v.stress/=v.weight;
    }
    return true;
}
}
