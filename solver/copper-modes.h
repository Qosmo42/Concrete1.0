#pragma once
#include "copper-tool.h"
#include "ritz.h"
namespace rolling::acoustic {
constexpr int L=48;
static double Q[L+1][Dmax],scale[Dmax],diag[L],off[L],Z[L][L];
static float result[L*3];
static double dot(const double *a,const double *b){
    double val=0.;
    for(int j=0;j<D;j++)val+=a[j]*b[j];
    return val;
}
static double unit(double *a){
    const double h=root(dot(a,a));
    if(h>0.)for(int j=0;j<D;j++)a[j]/=h;
    return h;
}
static int modes(int station,int type){
    // Reassemble the *unloading* stiffness at the actual rolling shape.
    // Plastic history and all friction anchors are read-only during this solve.
    const double y=copper.Y;
    copper.Y=1.e17;
    K.clear(D,6*S+8);
    for(int i=0;i<D;i++){Q[0][i]=0.;rhs[i]={};}
    const bool valid=form<false,true>();
    copper.Y=y;if(!valid)return 0;
    const double shift=sq(tau*320.);
    for(int i=0;i<N;i++){
        for(int j=0;j<3;j++){
            int m=i*3+j;
            K.h[m][0]+=p[i].mass*shift;
            scale[m]=root(p[i].mass);
            if(type==2)Q[0][m]=p[i].v[j]*scale[m];
        }
    }
    double closest=1.e9;
    int site=0;
    const double aim=station*.01*length;
    for(int id=0;id<nPad;id++){
        const auto &a=pads[id];
        const V v=a.old,h=v-V{toolX,gap+rollRadius,v.z};
        const bool active=h.norm()<rollRadius+.5*a.t;
        const bool ground=v.y<.5*a.t;
        const bool excite=type==1?ground:active;
        if(ground||active){
            const V normal=active?h.unit():ey;
            Mat C={};C.addDyad(normal,normal*(Kpad*a.area*.81));
            addLoad<true>(a,{},C);
        }
        if(excite&&type!=2){
            const double dy=type==0?rollRadius+.5*a.t-h.norm():.5*a.t-v.y;
            for(int j=0;j<9;j++){
                const int k=a.id[j]*3;
                const V src=active?h.unit():ey;
                const double f=a.area*dy*a.f[j]/scale[k];
                const V source=mirror(src,a.sg[j])*f;
                Q[0][k]+=source.x;Q[0][k+1]+=source.y;Q[0][k+2]+=source.z;
            }
        }
        const double d=sq(v.x-aim)+sq(type==1?a.v*100.:(1.-a.v)*100.);
        if(d<closest){closest=d;site=id;}
    }
    if(unit(Q[0])<1.e-10){
        const auto &a=pads[site];
        for(int j=0;j<9;j++){
            const int k=a.id[j]*3+1;
            Q[0][k]+=a.f[j]/scale[k];
        }
        if(unit(Q[0])<1.e-10)return 0;
    }
    if(!K.factor())return 0;
    for(int j=0;j<L;j++){
        auto q=Q[j+1];
        for(int i=0;i<D;i++)q[i]=Q[j][i]*scale[i];
        K.solve(q);
        for(int i=0;i<D;i++)q[i]*=scale[i];
        for(int u=0;u<=j;u++){
            const double z=dot(Q[u],q);
            for(int i=0;i<D;i++)q[i]-=Q[u][i]*z;
            if(u==j)diag[j]=z;
        }
        off[j]=unit(q);
    }
    const double tail=off[L-1];off[L-1]=0.;
    if(!ritz::diagonalize(diag,off,Z))return 0;
    int n=0;
    for(int i=0;i<L;i++){
        int j=0;
        for(int h=1;h<L;h++)if(diag[h]>diag[j])j=h;
        const double t=diag[j];diag[j]=0.;
        if(t<1.e-14)break;
        const double f=root(max(0.,1./t-shift))/tau;
        const double err=mag(tail*Z[j][L-1])/t;
        if(f<43.||f>15400.||err>.00055)continue;
        // Weight normal motion on the broad exposed walls. Rigid
        // translations parallel to the bed radiate very little.
        double power=0.;
        for(int k=0;k<N;k++){
            const int a=k%S,b=k-a;
            const V span=p[b+min(S-1,a+1)].x-p[b+max(0,a-1)].x;
            const V normal=ex.cross(span).unit();
            V v={};
            for(int h=0;h<L;h++){
                const double *u=Q[h]+k*3;
                v+=V{u[0],u[1],u[2]}*Z[j][h];
            }
            power+=sq(v.dot(normal));
        }
        result[n++]=f;result[n++]=Z[j][0]*root(power);result[n++]=err;
    }
    return n;
}
}
