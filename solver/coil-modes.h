#pragma once
#include "ritz.h"
#include "coil-solve.h"
namespace coil::modes {
// Mass-normalized, shifted inverse Lanczos. A coil's active length and
// boundary conditions change during the stroke. Re-assemble at the
// current configuration, omitting the motion integrator and viscosity.
constexpr int M=84;
static Twist Q[M+1][MAX],start[MAX];
static double D[M],E[M],Z[M][M],amp[MAX],polar[MAX];
static float result[M*3];
static double dd(int a,int b){
    double v=0.;
    for(int i=0;i<=N;i++)v+=Q[a][i].dot(Q[b][i]);
    return v;
}
static double normalize(int k){
    const double len=root(dd(k,k));
    for(int i=0;i<=N;i++)Q[k][i]=Q[k][i]*(1./max(len,1.e-20));
    return len;
}

static int scan(int pick,int kind){
    if(pick<0||pick>N)return 0;
    build(false,false,true);
    constexpr double shift=tau*tau*190.*190.;
    for(int i=0;i<=N;i++){
        amp[i]=root(X[i].mass);polar[i]=root(X[i].inertia);
        K.diag[i].a+=I(shift*X[i].mass);
        K.diag[i].d+=I(shift*X[i].inertia);
        Q[0][i]={};
    }
    const V radial=X[pick].R.apply(surf[pick].radial);
    const V along=X[pick].R.apply(X[pick].tangent.unit());
    const V axis=kind==1?radial*.887+along*.42+ey*.19:ey+radial*.131+along*.085;
    Q[0][pick].v=axis/amp[pick];
    if(kind&&pick+segments<=N){
        Q[0][pick+segments].v=-axis/amp[pick+segments];
        const V torque=ey.cross(axis)*r;
        Q[0][pick].r=torque/polar[pick];
        Q[0][pick+segments].r=torque/polar[pick+segments];
    }
    if(kind==3){
        // Release is distributed. Project the measured nodal velocities
        // immediately after separation onto the unloaded spring modes.
        for(int i=0;i<=N;i++)Q[0][i]={X[i].velocity.v*amp[i],X[i].velocity.r*polar[i]};
        if(dd(0,0)<1.e-18)return 0;
    }
    normalize(0);K.factor();
    for(int j=0;j<M;j++){
        auto a=Q[j+1];
        for(int i=0;i<=N;i++)a[i]={Q[j][i].v*amp[i],Q[j][i].r*polar[i]};
        K.substitute(a);
        for(int i=0;i<=N;i++){a[i].v=a[i].v*amp[i];a[i].r=a[i].r*polar[i];}
        for(int k=0;k<=j;k++){
            const double z=dd(k,j+1);
            for(int i=0;i<=N;i++)a[i]-=Q[k][i]*z;
            if(k==j)D[k]=z;
        }
        E[j]=normalize(j+1);
    }
    const double bound=E[M-1];E[M-1]=0.;
    if(!ritz::diagonalize(D,E,Z))return 0;
    int cnt=0;
    for(int j=0;j<M;j++){
        int l=0;
        for(int k=1;k<M;k++)if(D[k]>D[l])l=k;
        const double v=D[l];D[l]=0.;
        if(v<1.e-13)break;
        const double hz=root(max(0.,1./v-shift))/tau;
        const double residual=mag(bound*Z[l][M-1])/v;
        if(residual>.00085||hz>14500.||hz<16.)continue;
        // Observation at the source plus a nearby piece of vibrating wire.
        // Penalize rotary and torsional modes that move little air.
        const int j2=pick<N/2?pick+segments/2:pick-segments/2;
        V here={},there={};
        for(int k=0;k<M;k++){
            here+=Q[k][pick].v*Z[l][k];
            there+=Q[k][j2].v*Z[l][k];
        }
        const double gain=Z[l][0]*(.78*here.norm()+.34*there.norm());
        result[cnt++]=hz;result[cnt++]=gain;result[cnt++]=residual;
    }
    return cnt;
}
}
