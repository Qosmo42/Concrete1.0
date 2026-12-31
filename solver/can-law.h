#pragma once
#include "can-mesh.h"
namespace soda {
static double peakStrain;
// The uniaxial and biaxial parts of the plane-stress J2 return map
// decouple after transforming to the mean, difference and shear basis.
// C = diag(K,G,G) in these conjugate strain coordinates.
struct Stress{
    double mean,diff,shear;
    double value;
    inline double norm()const{return root(sq(mean)+3.*(sq(diff)+sq(shear)));}
    static inline double flow(double p){
        return Y+44.*p/(.013+p);
    }
    static inline double hardening(double p){
        return 44.*.013/sq(.013+p);
    }
    double update(Face &t,const Strain &e,double k,double g){
        const double x=e.xx,y=e.yy;
        const double a=k*(x+y),d=g*(x-y),h=g*2.*e.xy;
        mean=a;diff=d;shear=h;value=norm();
        double strength=flow(t.history);
        if(value<=strength)return 0.;
        const double aa=a*a,dd=3.*(d*d+h*h);
        double u=(value/strength-1.)/(3.*g),s=strength;
        double ma=0,md=0;
        for(int j=0;j<7;j++){
            ma=1./(1.+u*k);md=1./(1.+u*g*3.);
            const double q=root(aa*ma*ma+dd*md*md);
            s=flow(t.history+u*q);
            double f=q-s;
            if(mag(f)<.00005)break;
            double rate=hardening(t.history+u*q);
            double slope=(k*aa*ma*ma*ma+3.*g*dd*md*md*md)/q;
            u=max(0.,u+f/(slope*(1.-rate*u)+q*rate));
        }

        mean=a*ma;diff=d*md;shear=h*md;
        value=norm();
        const double dp=u*value;
        t.plastic.xx=u*(.5*mean+1.5*diff);
        t.plastic.yy=u*(.5*mean-1.5*diff);
        t.plastic.xy=u*(1.5*shear);
        t.history+=dp;
        const double work=.5*dp*(strength+value)*t.volume;
        t.energy+=work;plasticWork+=work;
        return dp;
    }
};
inline void link(int id,int a,Mat m){
    auto &l=links[id];l.m+=a==l.i?m:m.T();
}

inline double thinning(const Face &t){return limit(1./t.metric,.68,1.55);}
inline double formFace(Face &t){
    auto &a=node[t.id[0]],&b=node[t.id[1]],&c=node[t.id[2]];
    const V r=b.x-a.x,s=c.x-a.x;
    const V x=r*t.g[1].x+s*t.g[2].x,y=r*t.g[1].y+s*t.g[2].y;
    const V cross=x.cross(y);
    const double jac=cross.norm();
    t.metric=.5*r.cross(s).norm()/t.area;
    t.n=cross/max(1.e-12,jac);
    // Thin polar decomposition in R^3: rotations do no membrane work.
    const V u=(x+y.cross(t.n)).unit(),v=t.n.cross(u);
    const Strain e{x.dot(u)-1.,y.dot(v)-1.,.5*(x.dot(v)+y.dot(u))};
    Stress z;
    const double dp=z.update(t,e,K,G);
    if(dp>peakStrain){
        probes[31]=t.id[0];probes[32]=t.history;probes[33]=t.plastic.xx;probes[34]=t.plastic.yy;
        probes[35]=t.plastic.xy;probes[36]=e.xx;probes[37]=e.yy;probes[38]=e.xy;
    }
    if(dp>0.){
        const double dW=z.value*dp*t.volume;
        stretch.emit((a.x+b.x+c.x)/3.,dW,dp/hStep,z.value*dp);
        for(auto i:t.id)wear[i]+=dp/3.;
        // Multiplicative update in the intermediate configuration.
        // Fe = Q U. Preserve the elastic return U-dP while the reference
        // gradients evolve by right multiplication with I-U^-1 dP.
        const double inv=1./max(.1,jac);
        const double a=(1.+e.yy)*inv,b=-e.xy*inv,c=(1.+e.xx)*inv;
        const Strain &p=t.plastic;
        const double xx=1.-a*p.xx-b*p.xy,xy=-a*p.xy-b*p.yy;
        const double yx=-b*p.xx-c*p.xy,yy=1.-b*p.xy-c*p.yy;
        for(auto &m:t.g)m={xx*m.x+yx*m.y,xy*m.x+yy*m.y};
    }
    peakStress=max(peakStress,z.value);
    membrane+=.5*t.volume*(z.mean*z.mean/K+(z.diff*z.diff+z.shear*z.shear)/G);
    t.eq=z.value;
    V f[3];Mat B[3];
    for(int i=0;i<3;i++){
        const double dx=t.g[i].x,dy=t.g[i].y;
        B[i]={u*dx+v*dy,u*dx-v*dy,v*dx+u*dy};
        f[i]=(B[i].u*z.mean+B[i].v*z.diff+B[i].w*z.shear)*t.volume;
        force[t.id[i]]-=f[i];
    }
    // Elastic Gauss-Newton predictor: unloading or changes of
    // plastic flow keep the incremental problem positive definite.
    for(int i=0;i<3;i++){
        int j=(i+1)%3;
        const Mat &b=B[i];
        Mat d={b.u*(K*t.volume),b.v*(G*t.volume),b.w*(G*t.volume)};
        diagonal[t.id[i]]+=d.times(b.T());
        link(t.pair[i],t.id[i],d.times(B[j].T()));
    }
    if(t.metric<.902){
        // Sub-element lock-up of crushed folds: increasing gauge and
        // confinement oppose local compaction. Variations follow the
        // geometric area, not the elastic volume of the J2 update.
        double inv=.5/t.area;
        V g1=s.cross(t.n)*inv,g2=t.n.cross(r)*inv;
        V grad[3]={-g1-g2,g1,g2};
        double k=t.volume*13100.,C=t.metric-.902;
        for(int i=0;i<3;i++){
            const int j=(i+1)%3;
            force[t.id[i]]-=grad[i]*(k*C);
            diagonal[t.id[i]].addDyad(grad[i],grad[i]*k);
            Mat m{};m.addDyad(grad[i],grad[j]*k);
            link(t.pair[i],t.id[i],m);
        }
        membrane+=.5*k*C*C;
    }
    return dp;
}
inline void formHinge(Edge &p){
    if(p.r<0)return;
    const V l=face[p.l].n,r=face[p.r].n;
    const V a=node[p.a].x,b=node[p.b].x,c=node[p.c].x,d=node[p.d].x;
    const V axis=b-a;
    const double length=axis.norm(),inv=1./max(.01,length);
    // Resolve severe shear localisation even at nearly constant area.
    const double strain=length/p.length-1.;
    if(mag(strain)>.115){
        const V u=axis*inv;
        const double k=.62*E*p.thick,t=strain-(strain>0.?.115:-.115);
        const V f=u*(k*p.length*t);
        force[p.a]+=f;force[p.b]-=f;
        Mat d{};d.addDyad(u,u*k);
        diagonal[p.a]+=d;diagonal[p.b]+=d;
        links[&p-edge].m+=d.scaled(-1.);
        membrane+=.5*k*sq(p.length*t);
    }
    const double theta=arc(l.cross(r).dot(axis)*inv,l.dot(r));
    const double change=wrap(theta-p.angle);
    p.angle=theta;p.turn=change;
    const double gauge=.5*(thinning(face[p.l])+thinning(face[p.r]));
    // Once a section has yielded, curvature localises within the
    // wrinkle: use the band width, rather than the whole triangle
    // altitude, to integrate elastic unloading of the yielded layer.
    const double patch=(face[p.l].area+face[p.r].area)/p.length;
    const double band=max(5.3*p.thick,patch/(1.+3.4*p.plastic));
    double k=p.k*gauge*gauge*gauge*max(1.,patch/band);
    double yield=p.yield*gauge*gauge;
    double delta=wrap(theta-p.rest);
    const double cap=yield*(1.+.504*p.plastic/(p.plastic+.196));
    double m=k*delta;
    if(mag(m)>cap){
        // Through-thickness yield begins at sigma_y t^2/6. Continue
        // toward the fully plastic rectangular section moment t^2/4.
        const double move=(mag(m)-cap)/(k+.504*yield*.196/sq(.196+p.plastic));
        const double shift=m<0?-move:move;
        p.rest=wrap(p.rest+shift);
        p.plastic+=move;p.energy+=cap*move;
        bendWork+=cap*move;
        const double strain=.5*move*p.thick/min(patch,band);
        wear[p.a]+=.5*strain;wear[p.b]+=.5*strain;
        buckle.emit((a+b)*.5,cap*move,mag(change)/hStep,change*change*k);
        m-=k*shift;
    }
    bending+=.5*m*m/k;
    peakAngle=max(peakAngle,mag(change));
    // The two opposite altitude vectors and the reactions at the
    // hinge endpoints give the exact gradient of signed dihedral.
    const double tc=(c-a).dot(axis)*inv*inv,td=(d-a).dot(axis)*inv*inv;
    V gc=l*(-.5*axis.norm()/max(.05,face[p.l].area*face[p.l].metric));
    V gd=r*(-.5*axis.norm()/max(.05,face[p.r].area*face[p.r].metric));
    V gb=-(gc*tc+gd*td),ga=-gc-gd-gb;
    // A fold has finite gauge. Prevent neighbouring triangles from
    // going through each other as their signed angle approaches pi.
    if(mag(theta)>2.64){
        double reach=(.5*p.thick+.031)*(gc.norm()+gd.norm());
        double reserve=pi-mag(theta)-reach;
        double sign=theta<0.?-1.:1.;
        double barrier=1378./max(.5,gc.norm2()+gd.norm2());
        if(reserve<.038){
            double c=limit((.038-reserve)/.076);
            m+=sign*barrier*(reserve<-.038?-reserve:.038*c*c);
            k+=barrier*c;
        }
    }
    force[p.a]-=ga*m;force[p.b]-=gb*m;force[p.c]-=gc*m;force[p.d]-=gd*m;
    const V g[]={ga,gb,gc,gd};const int ids[]={p.a,p.b,p.c,p.d};
    int index=0;
    for(int i=0;i<4;i++){
        V t=g[i]*k;
        diagonal[ids[i]].addDyad(g[i],t);
        for(int j=i+1;j<4;j++){
            Pair &l=links[p.pair[index++]];
            if(ids[i]==l.i)l.m.addDyad(t,g[j]);else l.m.addDyad(g[j],t);
        }
    }
}
}
