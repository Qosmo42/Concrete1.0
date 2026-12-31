#pragma once
#include "beam-math.h"
namespace beam {
// Minimum-degree elimination. A plain helix is a chain; as the turns
// touch, edges appear and break in this graph. Each factorization is
// reused both for the hydraulic Schur complement and for modal solves.
template<int N> struct Sparse{
    Block h[N][N],diag[N]; // lower triangle addressed by natural order
    struct Row{int n,v[N];} row[N];
    unsigned used[N][N],iteration;
    int n,order[N],deg[N];
    inline void clear(int length){
        n=length;++iteration;
        for(int i=0;i<n;i++){diag[i]={};row[i].n=deg[i]=0;}
    }
    inline void add(int i,int j,const Block &b,bool minus=false){
        if(i==j){
            if(minus)diag[i]-=b;else diag[i]+=b;
            return;
        }
        const int a=max(i,j),c=min(i,j);
        if(used[a][c]!=iteration){
            used[a][c]=iteration;
            row[a].v[row[a].n++]=c;row[c].v[row[c].n++]=a;
            ++deg[a];++deg[c];h[a][c]={};
        }
        Block &v=h[a][c];
        if(minus)v-=(i>j?b:b.trans());else v+=(i>j?b:b.trans());
    }
    inline Block get(int i,int j)const{return i>j?h[i][j]:h[j][i].trans();}
    void factor(){
        int front=0;
        for(int k=0;k<n;k++){
            while(deg[front]<0)front++;
            int i=front;
            if(deg[i]>1)for(int t=front+1;t<n;t++)if(deg[t]>=0&&deg[t]<deg[i]){
                i=t;if(deg[i]<=1)break;
            }
            order[k]=i;
            Row &m=row[i];int p=0;
            deg[i]=-1;
            for(int r=0;r<m.n;r++)if(deg[m.v[r]]>=0){
                const int j=m.v[r];
                deg[j]--;m.v[p++]=j;
            }
            m.n=p;diag[i]=diag[i].inverse();
            for(int r=0;r<p;r++){
                const int a=m.v[r];
                const Block u=get(a,i).product(diag[i]);
                for(int s=r;s<p;s++){
                    const int b=m.v[s];
                    add(a,b,u.product(get(i,b)),true);
                }
                // After elimination the (i,a) pair is used only for
                // substitutions. Store L_ai directly, regardless of order.
                h[max(a,i)][min(a,i)]=u;
            }
        }
    }
    void substitute(Twist *x)const{
        for(int k=0;k<n;k++){
            const int i=order[k];
            const Row &m=row[i];
            for(int r=0;r<m.n;r++){
                const int j=m.v[r];
                x[j]-=h[max(i,j)][min(i,j)].apply(x[i]);
            }
            x[i]=diag[i].apply(x[i]);
        }
        for(int k=n-1;k>=0;k--){
            const int i=order[k];
            const Row &m=row[i];
            for(int r=0;r<m.n;r++){
                const int j=m.v[r];
                x[i]-=h[max(i,j)][min(i,j)].trans().apply(x[j]);
            }
        }
    }
};
}
