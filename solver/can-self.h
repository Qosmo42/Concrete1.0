#pragma once
#include "can-solve.h"
namespace soda::self {
// Non-adjacent triangles on opposite sides of a crease meet at either
// a vertex/face or an edge/edge pair. Use a vertex hash followed by
// exact closest features. Immediate mesh neighbours share the sheet
// and are never placed in contact with one another.
constexpr int bins=32768;
struct Ring{
    int faceId[8],edges[8],next,n,m;
};
static Ring star[nv];
static int head[bins];
inline void connect(){
    for(auto &s:star)s.m=s.n=0;
    for(int i=0;i<ne;i++){
        const auto &e=edge[i];
        star[e.a].edges[star[e.a].n++]=e.b;
        star[e.b].edges[star[e.b].n++]=e.a;
    }
    for(int i=0;i<nf;i++)for(int j:face[i].id)star[j].faceId[star[j].m++]=i;
}
inline int bucket(int i,int j,int k){
    return (U32(i)*73856093u^U32(j)*19349663u^U32(k)*83492791u)&(bins-1);
}
inline int bin(double x){return int(x*.202+80.);}

constexpr int limitPairs=nv*25;
struct Near{
    int id[4];
    double a[4];
    V n;
    double gap,width;
};
static Near tests[limitPairs];
static int nt,nVF,nEE,nCap,pressureCount,repairs;
static double worst,worstAfter,frictionWork,normalEnergy;
inline V change(const Near &t){
    V x{};
    for(int j=0;j<4;j++)x+=du[t.id[j]]*t.a[j];
    return x;
}
inline void contact(const Near &t,double stiffness){
    const V v=change(t);
    const double prediction=v.dot(t.n);
    if(t.gap>0.&&prediction+t.gap>=0.)return;
    // Linearized normal cone and velocity-regularized friction. The
    // Jacobian applies reciprocal force to both sides of each pair.
    const double k=stiffness*6.5;
    if(nc>=capacity){failure=6;return;}
    Contact &c=contacts[nc++];
    c.axis=t.n;
    double pressure=max(.0,-k*(t.gap+.72*prediction));
    V slip=v-t.n*prediction;
    double damp=min(64.,.153*pressure/root(slip.norm2()+.0025));
    if(t.gap<0.){
        worst=max(worst,-t.gap);
        normalEnergy+=.5*k*sq(t.gap);
        pressureCount++;
    }
    // Symmetric tangent drag on relative slip. Treating this as
    // a lagged force injects energy in light folds while unloading.
    c.damping=damp;
    c.k=k-damp;
    V force=t.n*(-k*t.gap);
    frictionWork+=slip.norm2()*damp;
    for(int j=0;j<4;j++){
        c.id[j]=t.id[j];c.a[j]=t.a[j];
        b[t.id[j]]+=force*t.a[j];
    }
}
inline void add(int a,int d,int e,int f,double A,double D,double E0,double F,V n,double gap,double width,double stiff){
    if(nt>=limitPairs){failure=7;return;}
    auto &q=tests[nt++];
    q={{a,d,e,f},{A,D,E0,F},n,gap,width};
    contact(q,stiff);
}
inline bool neighbour(int a,int d){
    for(int k=0;k<star[a].n;k++)if(star[a].edges[k]==d)return true;
    return false;
}
constexpr double margin=.69;
inline void vertex(int i,int j,V dif,double dd){
    // Consider a triangle only at its nearest corner.
    for(int u=0;u<star[j].m;u++){
        int number=star[j].faceId[u];
        const Face &t=face[number];
        if(mag(t.n.dot(dif))>margin)continue;
        const int which=t.id[0]==j?0:t.id[1]==j?1:2;
        const int k=t.id[(which+1)%3],l=t.id[(which+2)%3];
        if(k==i||l==i)continue;
        V e=node[k].x-node[j].x,f=node[l].x-node[j].x;
        const double a=e.dot(dif),c=f.dot(dif);
        const double h=e.norm2(),w=f.norm2();
        if(2*a>h||2*c>w)continue;
        const double q=e.dot(f);
        const double den=h*w-q*q;
        double y=w*a-q*c,z=h*c-q*a;
        if(y<=0.||z<=0.||y+z>=den)continue;
        y/=den;z/=den;
        const double signedGap=t.n.dot(dif);
        const double s=.5*(node[i].thickness+t.thick)+.042;
        const double gap=mag(signedGap)-s;
        const V n=signedGap<0.?-t.n:t.n;
        add(i,j,k,l,1.,y+z-1.,-y,-z,n,gap,s,376.);
        nVF++;
    }
}
inline void edgePair(int a,int d,V r,double d2){
    // At a closest pair choose the closer endpoint of each segment.
    // Dot bounds on the half segments eliminate remote pairs before
    // the two-parameter solve. This also covers corner and edge minima.
    const V x=node[a].x,y=node[d].x;
    const double thickness=(node[a].thickness+node[d].thickness)*.5+.036;
    const bool pair=d2<sq(margin);
    if(pair&&d2>eps){
        double dist=root(d2);
        add(a,d,d,d,1.,-1.,0.,0.,r/dist,dist-thickness,thickness,128.);
    }
    for(int j=0;j<star[a].n;j++){
        const int i=star[a].edges[j];
        if(i==d)continue;
        const V u=node[i].x-x;
        const double h=u.norm2(),ur=-r.dot(u);
        if(ur>h*.5+2.4*root(h))continue;
        if(ur>0.&&ur<=.5*h&&d2*h-sq(ur)<sq(margin)*h){
            double s=ur/h;
            const V delta=r+u*s;
            const double len=delta.norm();
            add(a,i,d,d,1.-s,s,-1.,0.,delta/max(1.e-8,len),len-thickness,thickness,113.);
        }
        if(ur+2.4*root(h)<0.)continue;
        for(int k=0;k<star[d].n;k++){
            const int b0=star[d].edges[k];
            if(b0==i||b0==a)continue;
            const V v=node[b0].x-y;
            const double w=v.norm2(),vr=r.dot(v);
            if(vr>.5*w+2.4*root(w))continue;
            const double uv=u.dot(v);
            double z=h*vr+uv*ur,e=w*ur+uv*vr;
            if(z<=0||e<=0)continue;
            const double det=h*w-uv*uv;
            if(z*2>det||e*2>det||det<1.e-7)continue;
            e/=det;z/=det;
            const V delta=r+u*e-v*z;
            if(delta.norm2()>sq(margin))continue;
            double len=delta.norm();
            add(a,i,d,b0,1.-e,e,z-1.,-z,delta/max(1.e-9,len),len-thickness,thickness,173.);
            nEE++;
        }
    }
    // The reverse edge-vertex case is not visited by vertex().
    for(int k=0;k<star[d].n;k++){
        int i=star[d].edges[k];
        if(i==a)continue;
        V v=node[i].x-y;
        double w=v.norm2(),vr=v.dot(r);
        if(vr>0.&&vr<=.5*w&&d2*w-vr*vr<sq(margin)*w){
            double z=vr/w;
            const V delta=r-v*z;
            const double len=delta.norm();
            add(a,d,i,i,1.,z-1.,-z,0.,delta/max(1.e-8,len),len-thickness,thickness,113.);
        }
    }
}

inline void ends(int i,int s){
    const Cap &c=lid[s];
    const V p=node[i].x-c.center,axis=s?-c.n:c.n;
    double h=p.dot(axis);
    if(h>(s?2.8:10.))return;
    V u=p-axis*h;
    double r=u.norm();
    if(r>=c.r+.35+margin)return;
    double inner=(s?1.72:1.03),slope=0.;
    if(!s){
        const double t=limit(r/23.83);
        inner+=6.36*(1.-t*t);
        slope=-12.72*t/23.83;
    }
    V n=(axis-u*(slope/max(.00001,r))).unit();
    double thick=.16+.5*node[i].thickness;
    // Distance to the finite end disk. A fold beyond the rolled
    // seam can rise outside the cap. On turning inward it first
    // meets the edge, never the far side of an infinite half-space.
    double height=(h-inner)*n.dot(axis),side=r-c.r+.48;
    V radial=u/max(.00001,r);
    double gap=max(height,side)-thick;
    if(side>0.&&height>0.){
        n=(n*height+radial*side).unit();
        gap=root(sq(side)+sq(height))-thick;
    }else if(side>height)n=radial;
    if(gap>margin)return;
    int a=c.start,b=a+sectors/3,d=b+sectors/3;
    V q=p-n*(gap+thick);
    double A=1./3.+q.dot(node[a].x-c.center)*(2./(3.*sq(c.r)));
    double B=1./3.+q.dot(node[b].x-c.center)*(2./(3.*sq(c.r)));
    add(i,a,b,d,1.,-A,-B,A+B-1.,n,gap,thick,317.);
    nCap++;
}
inline void collect(){
    nc=nt=nVF=nEE=nCap=repairs=pressureCount=0;
    normalEnergy=worstAfter=worst=0.;
    for(int i=0;i<bins;i++)head[i]=-1;
    for(int i=0;i<nv;i++){
        if(i>=sectors&&i<rows*sectors){ends(i,0);ends(i,1);}
        const V p=node[i].x;
        int x=bin(p.x),y=bin(p.y),z=bin(p.z);
        for(int a=x-1;a<=x+1;a++)for(int b=y-1;b<=y+1;b++)for(int c=z-1;c<=z+1;c++){
            for(int j=head[bucket(a,b,c)];j>=0;j=star[j].next){
                V q=p-node[j].x;
                double d2=q.norm2();
                if(d2>sq(4.14))continue;
                // Adjacent endpoints can belong to non-incident
                // primitives across a tightly folded one-ring. Cull
                // shared vertices per primitive, never per point pair.
                if(d2<sq(3.17)){
                    vertex(i,j,q,d2);vertex(j,i,-q,d2);
                }
                edgePair(i,j,q,d2);
            }
        }
        int b=bucket(x,y,z);star[i].next=head[b];head[b]=i;
    }
}

inline void guard(){
    for(int pass=0;pass<5;pass++){
        double low=0.;
        for(int i=0;i<nt;i++){
            const Near &t=tests[i];
            const double depth=-t.gap-t.n.dot(change(t))-.41*t.width;
            if(depth<=0.)continue;
            low=max(low,depth);
            double z=0,w[4];
            for(int j=0;j<4;j++){
                int id=t.id[j];
                double m=id<sectors||id>=rows*sectors?.012:1.;
                w[j]=m*t.a[j];z+=m*sq(t.a[j]);
            }
            V corr=t.n*(depth/max(1.e-10,z));
            for(int j=0;j<4;j++)du[t.id[j]]+=corr*w[j];
            repairs++;
        }
        worstAfter=low;
        if(low<1.e-6)break;
        project(du);
    }
}
}
