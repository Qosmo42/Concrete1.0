#pragma once
#include "can.h"
namespace soda {
static int hash[nv][8],degree[nv];
inline int join(int a,int b,int c,int f){
    int i=min(a,b),j=max(a,b);
    for(int q=0;q<degree[i];q++){
        int id=hash[i][q];
        Edge &p=edge[id];
        if(links[id].j!=j)continue;
        if(p.b!=a||p.a!=b||p.r>=0)failure=1;
        p.d=c;p.r=f;return id;
    }
    int id=np++;
    links[id].i=i;links[id].j=j;
    hash[i][degree[i]++]=id;
    Edge &p=edge[id];
    p={};p.a=a;p.b=b;p.c=c;p.l=f;p.r=-1;p.d=-1;
    return id;
}
inline void triangle(int a,int b,int c){
    Face &t=face[na];
    t={};
    t.id[0]=a;t.id[1]=b;t.id[2]=c;
    V x=node[b].ref-node[a].ref,y=node[c].ref-node[a].ref;
    t.n=x.cross(y);
    const double h=x.norm(),w=t.n.norm()/h;
    t.n=t.n.unit();
    t.area=.5*h*w;t.thick=(node[a].thickness+node[b].thickness+node[c].thickness)/3.;
    t.volume=t.area*t.thick;
    volume+=t.volume;area+=t.area;
    // Material frame is local to the undeformed triangle.
    const double shear=x.dot(y)/(h*h*w);
    t.g[0]={-1./h,shear-1./w};
    t.g[1]={1./h,-shear};
    t.g[2]={0,1./w};
    for(int k=0;k<3;k++){
        Particle &p=node[t.id[k]];
        p.mass+=rho*t.volume/3.;p.area+=t.area/3.;
        t.pair[k]=join(t.id[k],t.id[(k+1)%3],t.id[(k+2)%3],na);
    }
    na++;
}

inline void make(){
    gap=H;time=0.;epoch=0;np=na=failure=0;
    volume=mass=area=membrane=bending=plasticWork=bendWork=0;
    for(int i=0;i<nv;i++){
        const Out &a=out[i];Particle &p=node[i];
        p={};p.ref=p.x={a.x,a.y,a.z};p.thickness=a.plastic;
        du[i]={};degree[i]=0;
    }
    for(int j=0;j<rows;j++)for(int i=0;i<sectors;i++){
        int a=idx(i,j),b=idx(i+1,j),c=idx(i,j+1),d=idx(i+1,j+1);
        if(j%2){triangle(a,b,d);triangle(a,d,c);}
        else{triangle(a,b,c);triangle(b,d,c);}
    }
    if(np!=ne||na!=nf)failure=2;
    for(int i=0;i<ne;i++){
        Edge &p=edge[i];
        const V u=node[p.b].x-node[p.a].x;
        p.length=u.norm();
        if(p.r<0)continue;
        const Face &l=face[p.l],&r=face[p.r];
        int q=0;const int t0[]={p.a,p.b,p.c,p.d};
        for(int u=0;u<4;u++)for(int v=u+1;v<4;v++){
            int a=min(t0[u],t0[v]),b=max(t0[u],t0[v]),e=-1;
            if(u==2){
                e=np++;links[e].i=a;links[e].j=b;
            }else{
                for(int t=0;t<degree[a];t++)if(links[hash[a][t]].j==b)e=hash[a][t];
            }
            if(e<0||e>=maxPair)failure=4;
            p.pair[q++]=e;
        }
        double a=arc(u.dot(l.n.cross(r.n))/p.length,l.n.dot(r.n));
        p.angle=p.original=p.rest=a;
        const double t=p.thick=(l.thick+r.thick)*.5;
        const double D=E*t*t*t/(12.*(1.-nu*nu));
        p.k=D*p.length*p.length/(l.area+r.area);
        p.yield=Y*t*t*p.length/6.;
    }

    for(int s=0;s<2;s++){
        Cap &c=lid[s];
        c={{0,s?H-lip:foot,0},ex,ey,ez,s?lipRadius:baseRadius,s*rows*sectors};
        for(int k=0;k<sectors;k++)node[c.start+k].mass+=(s?3.054:1.763)/sectors;
    }
    for(auto &a:node)mass+=a.mass;
}
struct Twist{V t,w;};
inline Twist decompose(const Cap &c,const V *a){
    V t{},w{};
    for(int i=c.start;i<c.start+sectors;i++){
        t+=a[i];w+=(node[i].x-c.center).cross(a[i]);
    }
    return {t/double(sectors),(w*2.-c.n*c.n.dot(w))/(sq(c.r)*sectors)};
}
inline void project(V *x){
    for(auto &c:lid){
        auto q=decompose(c,x);
        for(int k=c.start;k<c.start+sectors;k++)x[k]=q.t+q.w.cross(node[k].x-c.center);
    }
}
// Exact rigid motion of a rolled seam. The circle carries forces and
// moments without leaking the corresponding work into artificial radial
// springs. The recessed end panel does not carry in-plane shell strain.
inline void moveRim(Cap &c){
    auto q=decompose(c,du);
    c.center+=q.t;
    c.u=(c.u+q.w.cross(c.u)).unit();
    c.n=(c.n+q.w.cross(c.n)).unit();
    c.w=c.u.cross(c.n).unit();c.n=c.w.cross(c.u);
    for(int i=c.start;i<c.start+sectors;i++){
        auto &p=node[i];
        V y=c.center+c.u*p.ref.x+c.w*p.ref.z;
        du[i]=y-p.x;p.x=y;
    }
}
}
