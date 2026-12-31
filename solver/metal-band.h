#pragma once
#include "solid-math.h"
namespace metal {
using namespace solid;
// Lower Cholesky stored by column in a fixed half band. Each row of
// control points interacts with its two adjacent rows on either side.
// Factor once and back-substitute the load and two carriage derivatives.
template<int D,int B>struct Band{
    alignas(16) double h[D][B+4];
    int n,w;
    double minimum;
    inline void clear(int count,int width){
        n=count;w=width;
        for(int j=0;j<n;j++)for(int k=0;k<=w;k++)h[j][k]=0.;
    }
    inline void add(int j,int i,double v){
        if(j>=i)h[i][j-i]+=v;
    }
    inline bool factor(){
        minimum=1.e28;
        for(int j=0;j<n;j++){
            auto a=h[j];minimum=min(minimum,a[0]);
            const int m=min(n-1-j,w);
            if(!(a[0]>.000001))return false;
            const double inv=1./root(a[0]);
            a[0]=inv;
            for(int i=1;i<=m;i++)a[i]*=inv;
            for(int i=1;i<=m;i++){
                const double t=a[i];
                auto p=a+i,q=h[i+j];
                int k=0;
#ifdef __wasm_simd128__
                using Pair=double __attribute__((vector_size(16),aligned(1),may_alias));
                const Pair s={t,t};
                for(;k<=m-i-7;k+=8){
                    *reinterpret_cast<Pair *>(q+k)-=(*reinterpret_cast<Pair *>(p+k))*s;
                    *reinterpret_cast<Pair *>(q+k+2)-=(*reinterpret_cast<Pair *>(p+k+2))*s;
                    *reinterpret_cast<Pair *>(q+k+4)-=(*reinterpret_cast<Pair *>(p+k+4))*s;
                    *reinterpret_cast<Pair *>(q+k+6)-=(*reinterpret_cast<Pair *>(p+k+6))*s;
                }
#endif
                for(;k<=m-i;k++)q[k]-=p[k]*t;
            }
        }
        return true;
    }
    template<class T>inline void solve(T *v)const{
        for(int j=0;j<n;j++){
            auto a=h[j];auto p=v+j;
            const int m=min(w,n-1-j);
            const T r=p[0]*a[0];p[0]=r;
            for(int i=1;i<=m;i++)p[i]-=r*a[i];
        }
        for(int j=n-1;j>=0;j--){
            auto a=h[j];auto p=v+j;
            T r=p[0];
            const int m=min(w,n-1-j);
            for(int i=1;i<=m;i++)r-=p[i]*a[i];
            v[j]=r*a[0];
        }
    }
};
}
