#pragma once
#include "mint-law.h"
namespace mint {
inline void assign(Quad &q,int i,int j){
    const int k[4]={id(i,j),id(i,j+1),id(i+1,j),id(i+1,j+1)};
    q={};
    for(int l=0;l<4;l++){q.id[l*2]=k[l]*2;q.id[l*2+1]=k[l]*2+1;}
    for(int l=0;l<4;l++){
        const double u=.5+(l&2?1.:-1.)*.28867513459481287;
        const double v=.5+(l&1?1.:-1.)*.28867513459481287;
        Point a={},b={},x={};
        const double dr[]={v-1.,-v,1.-v,v},dz[]={u-1.,1.-u,-u,u};
        const double n[]={(1.-u)*(1.-v),(1.-u)*v,u*(1.-v),u*v};
        for(int z=0;z<4;z++){
            const Point p=point[k[z]].start;
            x+=p*n[z];a+=p*dr[z];b+=p*dz[z];
        }
        const double det=a.r*b.z-a.z*b.r;
        const double dV=.25*tau*x.r*det;
        q.weight[l]=dV;q.volume+=dV;
        for(int z=0;z<4;z++){
            q.gradient[l][z]={(dr[z]*b.z-dz[z]*a.z)/det,(dz[z]*a.r-dr[z]*b.r)/det};
            q.hoop[l][z]=n[z]/x.r;
            point[k[z]].mass+=dV*n[z]*rho;
        }
    }
    initialV+=q.volume;
}
template<bool tangent>inline bool element(Quad &q){
    double vf=0.,dV[8]={},f[8]={};
    double C[8][8]={},D[8][8]={};
    q.eq=q.stress=q.work=q.tension=0.;
    for(int l=0;l<4;l++){
        const double weight=q.weight[l];
        F x={},h[8];
        for(int k=0;k<4;k++){
            const auto g=q.gradient[l][k];
            const double hoop=q.hoop[l][k];
            const auto p=point[q.id[2*k]>>1].q;
            h[2*k]={g.r,g.z,0.,0.,hoop};
            h[2*k+1]={0.,0.,g.r,g.z,0.};
            x.a+=p.r*g.r;x.b+=p.r*g.z;
            x.c+=p.z*g.r;x.d+=p.z*g.z;x.t+=p.r*hoop;
        }
        Geometry m;
        if(!m.compute(x))return false;
        const double j=m.det*x.t;
        balance.jacMin=min(balance.jacMin,j);
        vf+=weight*j;
        // A small assumed-strain stabilization on the nonconstant
        // dilatation modes avoids unchecked changes of sign inside
        // a ring when neighbouring nodes pass opposing tool slopes.
        const double local=hourglass*(j-1.);
        balance.elastic+=.5*local*(j-1.)*weight;
        const auto out=update<tangent>(m.dev,q.old[l]);
        q.next[l]=out.next;
        q.eq+=weight*out.next.acc;
        q.stress+=weight*out.stress;
        q.work+=weight*out.work;
        balance.elastic+=weight*out.energy;
        balance.strain=max(balance.strain,out.increment);
        balance.eqMax=max(balance.eqMax,out.next.acc);
        Geometry::Variation B[8];
        for(int i=0;i<8;i++){
            const auto v=B[i]=m.diff(h[i]);
            dV[i]+=v.j*weight;
            f[i]+=(v.B.dot(out.S)+v.j*local)*weight;
            if(tangent){
                const V a=out.tangent.apply(v.B);
                for(int k=0;k<=i;k++){
                    const auto &w=B[k];
                    const double u=h[i].dJ(h[k]);
                    const double t=u*x.t+v.det*h[k].t+w.det*h[i].t;
                    D[i][k]+=weight*t;
                    C[i][k]+=weight*(v.j*w.j*hourglass+relax*local*t);
                    C[i][k]+=weight*(w.B.dot(a)+relax*out.S.dot(m.hessian(h[i],h[k],v,w,u)));
                }
            }
        }
    }
    // One mean dilatation per quadrilateral. The averaged determinant
    // is the exact current ring volume, even with a tapered boundary.
    const double J=vf/q.volume;
    const double p=(bulk-hourglass)*(J-1.);
    q.tension=bulk*(J-1.);
    q.eq/=q.volume;q.stress/=q.volume;
    balance.elastic+=.5*(bulk-hourglass)*q.volume*sq(J-1.);
    balance.plastic+=q.work;balance.volume+=vf;
    for(int i=0;i<8;i++){
        const int a=q.id[i];
        residual[a]-=f[i]+p*dV[i];
        if(tangent)for(int j=0;j<=i;j++){
            const double k=C[i][j]+(bulk-hourglass)*dV[i]*dV[j]/q.volume+relax*p*D[i][j];
            matrix.add(a,q.id[j],k);
        }
    }
    return true;
}
inline void mesh(){
    initialV=0.;total=(nr+1)*(nz+1);nd=2*total;
    width=2*nz+5;
    for(int i=0;i<=nr;i++)for(int j=0;j<=nz;j++){
        const double u=double(i)/nr,w=double(j)/nz;
        // Smaller surface cells resolve friction and the edge round.
        const double a=1.-u;
        const double x=R*(u+.164*u*a);
        const double y=H*(w+.439*(2.*w-1.)*w*(1.-w));
        const double t=max(0.,lip-H*min(y/H,1.-y/H));
        const double corner=lip-root(max(0.,lip*lip-t*t));
        Site &p=point[id(i,j)];p={};
        p.start=p.x=p.q={x-corner*sq(sq(u)),y};
    }
    for(int i=0;i<nr;i++)for(int j=0;j<nz;j++)assign(cells[i*nz+j],i,j);
    weight=rho*initialV;
}
}
