#pragma once
// Large-strain projection for a material mesh. The B-bar constraint
// conserves cell volume in the velocity problem to first order. Neither
// finite advection nor pinning a new rollover node is actually linear.
// Compute the smallest mass-weighted correction that conserves *each*
// original ring volume without moving through a die or across the axis.
namespace volumeStep {
struct Row{
    int column[4],n;
    double c[4];
    inline void add(int k,double x){column[n]=k;c[n++]=x;}
};
static Row g[2*nodes];
constexpr int width=nr+1;
static double band[ne][width+1],rhs[ne],lambda[ne];
inline void factor(){
    for(int i=0;i<ne;i++){
        int n=min(width,i);
        double *row=band[i];
        for(int j=n;j>=0;j--){
            const double *u=band[i-j];
            double a=row[j];
            for(int k=j+1;k<=n;k++)a-=row[k]*u[k-j];
            if(j){
                row[j]=a*u[0];rhs[i]-=row[j]*rhs[i-j];
            }else row[0]=1./__builtin_sqrt(max(1.e-15,a));
        }
        rhs[i]*=row[0];
    }
    for(int i=ne-1;i>=0;i--){
        double x=rhs[i];
        for(int j=1;j<=min(ne-1-i,width);j++)x-=band[i+j][j]*lambda[i+j];
        lambda[i]=x*band[i][0];
    }
}
inline double project(){
    for(auto &r:g)r.n=0;
    double error=0.;
    for(int j=0;j<nz;j++)for(int i=0;i<nr;i++){
        int k=idx(i,j),e=i+nr*j;
        int corners[]={k,k+1,k+nr+2,k+nr+1};
        const double defect=cell[e].volume-ring(k);
        rhs[e]=defect;
        error=max(error,magnitude(defect)/cell[e].volume);
        for(auto &v:band[e])v=0.;
        for(int t=0;t<4;t++){
            int node=corners[t];
            const RZ a=point[corners[(t+3)&3]].x,b=point[node].x,c=point[corners[(t+1)&3]].x;
            // d/dx of pi integral r^2 dz along the four straight edges.
            const double dr=PI/3.*((b.z-a.z)*(b.r*2.+a.r)+(c.z-b.z)*(b.r*2.+c.r));
            const double dz=PI/3.*(a.r-c.r)*(a.r+b.r+c.r);
            g[2*node].add(e,dr);g[2*node+1].add(e,dz);
        }
    }
    if(error<2.e-11)return error;
    for(int i=0;i<count;i++){
        if(constraint(i))continue;
        const Row &a=g[i];
        const double inv=1./point[i/2].volume;
        for(int j=0;j<a.n;j++){
            int r=a.column[j];
            const double x=a.c[j]*inv;
            for(int k=0;k<=j;k++)band[r][r-a.column[k]]+=x*a.c[k];
        }
    }
    factor();
    for(int i=0;i<count;i++){
        if(constraint(i))continue;
        Vertex &p=point[i/2];
        const Row &a=g[i];
        double y=0;
        for(int j=0;j<a.n;j++)y+=a.c[j]*lambda[a.column[j]];
        if(i%2)p.x.z+=y/p.volume;else p.x.r+=y/p.volume;
    }
    return error;
}
}
