#pragma once
#include "solid-math.h"
namespace elasticModes {
using namespace solid;
// Small generalized real symmetric eigenproblems. Both matrices are
// real and stored by lower triangle. Reduce by Cholesky, diagonalize
// using cyclic Jacobi and recover mass-orthonormal displacement modes.
template<int N>struct Dense{
    double K[N][N],M[N][N],Q[N][N];
    int n;
    void clear(int count){
        n=count;
        for(int i=0;i<n;i++)for(int j=0;j<n;j++){
            M[i][j]=K[i][j]=0.;Q[i][j]=(i==j?1.:0.);
        }
    }
    bool solve(){
        for(int i=0;i<n;i++)for(int j=0;j<=i;j++){
            double sum=M[i][j];K[j][i]=K[i][j];
            for(int k=0;k<j;k++)sum-=M[i][k]*M[j][k];
            if(i==j&&sum<=0.)return false;
            M[i][j]=i==j?root(sum):sum/M[j][j];
        }
        for(int i=0;i<n;i++){
            for(int j=0;j<n;j++){
                double a=K[i][j];
                for(int k=0;k<i;k++)a-=M[i][k]*K[k][j];
                K[i][j]=a/M[i][i];
            }
        }
        for(int i=0;i<n;i++)for(int j=0;j<=i;j++){
            double a=K[i][j];
            for(int k=0;k<j;k++)a-=M[j][k]*K[i][k];
            K[i][j]=a/M[j][j];K[j][i]=K[i][j];
        }
        for(int count=0;count<54;count++){
            int terms=0;
            for(int i=0;i<n;i++)for(int j=i+1;j<n;j++){
                const double b=K[i][j];
                if(mag(b)<1.e-9+2.e-14*root(mag(K[i][i]*K[j][j])))continue;
                double a=(K[j][j]-K[i][i])/(2.*b);
                const double t=(a<0.?-1.:1.)/(mag(a)+root(1.+a*a));
                const double c=1./root(1.+t*t),s=t*c;
                K[i][i]-=t*b;K[j][j]+=t*b;K[i][j]=K[j][i]=0.;
                for(int k=0;k<n;k++){
                    if(k!=i&&k!=j){
                        const double x=K[i][k],y=K[j][k];
                        K[k][i]=K[i][k]=c*x-s*y;
                        K[k][j]=K[j][k]=s*x+c*y;
                    }
                    const double x=Q[i][k],y=Q[j][k];
                    Q[i][k]=c*x-s*y;Q[j][k]=s*x+c*y;
                }
                terms++;
            }
            if(!terms)break;
        }
        for(int k=0;k<n;k++){
            for(int j=n-1;j>=0;j--){
                double a=Q[k][j];
                for(int i=j+1;i<n;i++)a-=M[i][j]*Q[k][i];
                Q[k][j]=a/M[j][j];
            }
        }
        return true;
    }
    int smallest(){
        int j=0;
        for(int i=1;i<n;i++)if(K[i][i]<K[j][j])j=i;
        return j;
    }
    double hz(int j){return root(max(0.,K[j][j]))/tau;}
    void drop(int j){K[j][j]=1.e32;}
};
}
