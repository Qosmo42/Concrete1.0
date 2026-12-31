#pragma once
#include "solid-math.h"
namespace ritz{
using namespace solid;
template<int M>inline bool diagonalize(double (&D)[M],double (&E)[M],double (&Z)[M][M]){
    // Implicit shifted QL on the tridiagonal projection. Keep Z by
    // columns for the Ritz residual and the source/receiver factors.
    for(int l=0;l<M;l++)for(int i=0;i<M;i++)Z[l][i]=l==i?1.:0.;
    for(int l=0;l<M;l++){
        int it=0;
        while(true){
            int m=l;
            for(;m<M-1;m++)if(mag(E[m])<2.e-14*(mag(D[m])+mag(D[m+1])))break;
            if(m==l)break;
            if(++it>40)return false;
            double g=(D[l+1]-D[l])/(2.*E[l]);
            g=D[m]-D[l]+E[l]/(g+(g<0.?-1.:1.)*root(1.+g*g));
            double c=1.,s=1.,p=0.;
            bool again=false;
            for(int j=m-1;j>=l;j--){
                const double f=s*E[j],b=c*E[j],h=root(f*f+g*g);
                E[j+1]=h;
                if(h<1.e-34){D[j+1]-=p;E[m]=0.;again=true;break;}
                s=f/h;c=g/h;
                const double u=D[j+1]-p;
                const double a=(D[j]-u)*s+2.*c*b;
                p=s*a;D[j+1]=u+p;g=c*a-b;
                for(int k=0;k<M;k++){
                    const double x=Z[j+1][k],y=Z[j][k];
                    Z[j+1][k]=s*y+c*x;Z[j][k]=c*y-s*x;
                }
            }
            if(!again){D[l]-=p;E[l]=g;E[m]=0.;}
        }
    }
    return true;
}
}
