#pragma once
#include "steel.h"
namespace forge {
// Updated Lagrangian Q1 quadrilaterals. There are two meridional
// velocity components per node. The closing speed V multiplies the
// dimensionless velocity field below. Work multipliers are stresses.
// The local pressure uses a constant-volume mode per element (B-bar).
constexpr int count=nodes*2,band=2*(nr+2)+1;
constexpr double smoothing=.0064,slip=.0034,bulkRatio=6800.;
struct Mode{
    double x,y,z;
    inline Mode operator*(double s)const{return {x*s,y*s,z*s};}
    inline Mode operator+(Mode v)const{return {x+v.x,y+v.y,z+v.z};}
    inline double dot(Mode t)const{return x*t.x+y*t.y+z*t.z;}
};
struct Sample{
    Mode b[8];
    double weight;
};
struct Element{
    Sample at[4];
    double div[8];
    int k[8];
    double weight,strength,exponent,bulk;
};
struct Contact{
    double weight,stress,gap,shear;
    double alpha;
};
static Contact face[2][capacity];
static Element elements[ne];
static double v[count],candidate[count],increment[count],gradient[count];
static int active[2]={nr,nr},foot[2]={nr,nr};
// The free edges can roll onto the dies from either side of an annulus.
// 'active' indexes the current material edge, while the last solved
// footprint is retained for heat exchange and the pressure quadrature.
static int inside[2],innerContact[2];
static double bridgeGap;
inline int rawEdge(int s,int r){
    if(r<0)return idx(0,s*nz-(1-2*s)*r);
    return r<=nr?idx(r,s*nz):idx(nr,s*nz+(1-2*s)*(r-nr));
}
inline int edge(int s,int r){return rawEdge(s,r-innerContact[s]);}
static double lower[count][band+1];
static double residual,condition,stressResidual,contactLow,volumeError;
static bool initialized;
inline bool constraint(int k){
    // Axis and impenetrable end faces.
    int n=k/2;
    if(k%2==0)return initialBore==0&&n%(nr+1)==0;
    int j=n/(nr+1);
    if(n%(nr+1)==0&&(j<=inside[0]||nz-j<=inside[1]))return true;
    return j==0||j==nz||(n%(nr+1)==nr&&(j<=active[0]-nr||nz-j<=active[1]-nr));
}
inline void setup(Element &e,int k,int index){
    const RZ a=point[k].x,b=point[k+1].x,c=point[k+nr+2].x,d=point[k+nr+1].x;
    int ids[]={k,k+1,k+nr+1,k+nr+2};
    double T=0;
    for(int j=0;j<4;j++){
        e.k[2*j]=2*ids[j];e.k[2*j+1]=2*ids[j]+1;
        e.div[2*j]=e.div[2*j+1]=0;
        T+=point[ids[j]].temperature*.25;
    }
    const Line mat=strength(T,cell[index].plastic);
    e.strength=law(mat,velocity/h)*power(1.+sq(smoothing),.5*(1.-mat.exponent));
    e.exponent=mat.exponent;
    e.bulk=e.strength*bulkRatio;
    double volume=0;
    for(int i=0;i<4;i++){
        Sample &q=e.at[i];
        const double x=.5+((i&1)?.5:-.5)*invRoot3,y=.5+((i&2)?.5:-.5)*invRoot3;
        const RZ du=(b-a)*(1.-y)+(c-d)*y,dv=(d-a)*(1.-x)+(c-b)*x;
        double r=(a.r*(1.-x)+b.r*x)*(1.-y)+(d.r*(1.-x)+c.r*x)*y;
        const double jac=du.cross(dv);
        const double nx[4]={y-1.,1.-y,-y,y},ny[4]={x-1.,-x,1.-x,x};
        const double n[4]={(1.-x)*(1.-y),x*(1.-y),(1.-x)*y,x*y};
        q.weight=.25*tau*r*jac;
        volume+=q.weight;
        // Invariants in an orthonormal frame in the trace-free subspace.
        // |B v|^2 = 2/3 h^2 D':D'. D_theta=vr/r also at axis-adjacent points.
        for(int j=0;j<4;j++){
            const double dr=(nx[j]*dv.z-ny[j]*du.z)*h/jac;
            const double dz=(-nx[j]*dv.r+ny[j]*du.r)*h/jac;
            const double hoop=n[j]*h/r;
            q.b[2*j]={(dr+hoop)/3.,(dr-hoop)*invRoot3,dz*invRoot3};
            q.b[2*j+1]={-2./3.*dz,0.,dr*invRoot3};
            e.div[2*j]+=(dr+hoop)*q.weight;
            e.div[2*j+1]+=dz*q.weight;
        }
    }
    for(double &a:e.div)a/=volume;
    e.weight=cell[index].volume/h;
    for(auto &s:e.at)s.weight*=e.weight/volume;
}
inline void assemble(){
    if(!initialized){
        for(int i=0;i<nodes;i++){
            v[2*i]=point[i].x.r/(2.*h);
            v[2*i+1]=-point[i].x.z/h;
        }
        initialized=true;
    }
    for(int j=0;j<nz;j++)for(int i=0;i<nr;i++)setup(elements[i+nr*j],idx(i,j),i+nr*j);
    for(int s=0;s<2;s++){
        innerContact[s]=inside[s];
        foot[s]=active[s]+inside[s];
    }
    for(int s=0;s<2;s++)for(int i=0;i<foot[s];i++){
        Contact &p=face[s][i];
        int k=edge(s,i),l=edge(s,i+1);
        double a=point[k].x.r,b=point[l].x.r;
        p.weight=PI*(b*b-a*a);p.alpha=(a+a+b)/(3.*(a+b));
        const int r=i-innerContact[s];
        const int ce=r<0?nr*(s?nz+r:-1-r):
            r<nr?r+s*nr*(nz-1):nr-1+nr*(s?nz-1-(r-nr):r-nr);
        const Line q=strength(.5*(point[k].temperature+point[l].temperature),cell[ce].plastic);
        p.stress=friction*invRoot3*law(q,velocity/h);
    }
}

// The matrix is positive definite on the free degrees of freedom.
// Build only its lower band. G is divided by closing speed so the
// derivative with respect to a die velocity is a force.
template<bool form> inline double evaluate(const double *a){
    if(form)for(int i=0;i<count;i++){
        gradient[i]=0.;
        for(int k=0;k<=band;k++)lower[i][k]=0.;
    }
    double objective=0;
    for(const auto &e:elements){
        double u[8],div=0,g[8],m[8][8];
        for(int j=0;j<8;j++){
            u[j]=a[e.k[j]];div+=e.div[j]*u[j];
        }
        objective+=.5*e.weight*e.bulk*div*div;
        if(form)for(int j=0;j<8;j++){
            const double f=e.weight*e.bulk*e.div[j];
            g[j]=div*f;
            for(int k=0;k<=j;k++)m[j][k]=f*e.div[k];
        }
        for(const Sample &q:e.at){
            Mode d{};
            for(int j=0;j<8;j++)d=d+q.b[j]*u[j];
            double square=d.dot(d)+sq(smoothing);
            double t=q.weight*e.strength*power(square,.5*(e.exponent-1.));
            objective+=t*square/(e.exponent+1.);
            if(form)for(int j=0;j<8;j++){
                double b=d.dot(q.b[j]);
                g[j]+=t*b;
                const Mode z=(q.b[j]+d*((e.exponent-1.)*b/square))*t;
                for(int k=0;k<=j;k++)m[j][k]+=z.dot(q.b[k]);
            }
        }
        if(form)for(int j=0;j<8;j++){
            int i=e.k[j];gradient[i]+=g[j];
            for(int k=0;k<=j;k++)lower[i][i-e.k[k]]+=m[j][k];
        }
    }
    for(int s=0;s<2;s++)for(int i=0;i<foot[s];i++){
        Contact &p=face[s][i];int k=2*edge(s,i),l=2*edge(s,i+1);
        double A=p.alpha,B=1.-A;
        double gap=a[k]*A+a[l]*B;
        double square=gap*gap+slip*slip,norm=__builtin_sqrt(square);
        double w=p.stress*p.weight,grad=w*gap/norm;
        objective+=w*(norm-slip);
        if(form){
            double hess=w*sq(slip)/(norm*square);
            gradient[k]+=A*grad;gradient[l]+=B*grad;
            lower[k][0]+=A*A*hess;lower[l][0]+=B*B*hess;
            lower[max(k,l)][max(k,l)-min(k,l)]+=A*B*hess;
        }
    }
    return objective;
}
inline double direction(){
    double maximum=0.,floor=1.e50;
    for(int i=0;i<count;i++){
        if(constraint(i)){
            for(int k=1;k<=band&&i+k<count;k++)lower[i+k][k]=0;
            for(int k=1;k<=band;k++)lower[i][k]=0;
            lower[i][0]=1;gradient[i]=0;
        }
    }
    for(int i=0;i<count;i++){
        const int n=min(i,band);
        double *v=lower[i],b=-gradient[i];
        for(int j=n;j>0;j--){
            double a=v[j];const double *u=lower[i-j];
            for(int k=j+1;k<=n;k++)a-=v[k]*u[k-j];
            v[j]=a*u[0];b-=v[j]*increment[i-j];
        }
        double x=v[0];
        for(int j=1;j<=n;j++)x-=v[j]*v[j];
        v[0]=1./__builtin_sqrt(max(x,1.e-12));
        increment[i]=b*v[0];
        if(!constraint(i)){
            maximum=max(maximum,x);floor=min(floor,x);
        }
    }
    condition=maximum/floor;
    double slope=0.;
    for(int i=count-1;i>=0;i--){
        double x=increment[i];
        for(int j=1;j<=min(band,count-1-i);j++)x-=lower[i+j][j]*increment[i+j];
        increment[i]=x*lower[i][0];slope+=gradient[i]*increment[i];
    }
    return slope;
}
inline double error(){
    double err=0.,n=0.,peak=0;
    for(int j=0;j<count;j++){
        if(constraint(j))n+=sq(gradient[j]);
        else {err+=sq(gradient[j]);peak=max(peak,magnitude(gradient[j]));}
    }
    stressResidual=__builtin_sqrt(err/max(.0001,n));
    return peak/max(1.,merit);
}
inline void minimize(int passes){
    assemble();
    for(iteration=0;;iteration++){
        merit=evaluate<true>(v);
        residual=error();
        if(iteration>=passes||residual<.0000008)break;
        double slope=direction(),step=1.;
        if(slope>=0){evaluate<true>(v);break;}
        while(step>1.e-5){
            for(int j=0;j<count;j++)candidate[j]=v[j]+increment[j]*step;
            if(evaluate<false>(candidate)<merit+.0001*step*slope)break;
            step*=.5;
        }
        if(step<=1.e-5){evaluate<true>(v);break;}
        for(int i=0;i<count;i++)v[i]=candidate[i];
    }
}

inline void recover(){
    load=deformation=shearLoss=strainPeak=indexRate=meanStress=meanRate=0;
    for(int i=0;i<ne;i++){
        Element &e=elements[i];Cell &c=cell[i];
        double trace=0;for(int j=0;j<8;j++)trace+=e.div[j]*v[e.k[j]];
        c.flow=0;c.rate=0;c.work=e.weight*e.bulk*sq(trace);
        for(const Sample &q:e.at){
            Mode d{};
            for(int j=0;j<8;j++)d=d+q.b[j]*v[e.k[j]];
            const double n=d.dot(d),x=__builtin_sqrt(n+sq(smoothing));
            const double weight=q.weight/e.weight;
            double t=e.strength*power(x,e.exponent);
            c.flow+=weight*t;c.work+=q.weight*t*n/x;
            c.rate+=weight*__builtin_sqrt(n)*velocity/h;
        }
        deformation+=c.work;
        meanRate+=c.rate*c.volume;
        meanStress+=c.flow*c.volume;
        indexRate+=e.exponent*c.work;
        strainPeak=max(strainPeak,c.rate);
    }
    for(int s=0;s<2;s++)for(int i=0;i<foot[s];i++){
        Contact &p=face[s][i];int k=2*edge(s,i),l=2*edge(s,i+1);
        double q=v[k]*p.alpha+v[l]*(1.-p.alpha);
        p.gap=q*velocity;p.shear=p.stress*q/__builtin_sqrt(q*q+sq(slip));
        shearLoss+=p.shear*p.weight*q;
    }
    load=deformation+shearLoss;
    indexRate/=max(1.,deformation);
    meanStress/=initialVolume;meanRate/=initialVolume;
    forceResidual=0;contactLow=1.e9;
    for(int s=0;s<2;s++){
        double weights[capacity+1]={},fn[capacity+1],total=0;
        for(int i=0;i<foot[s];i++){
            const Contact &p=face[s][i];
            weights[i]+=p.weight*p.alpha;weights[i+1]+=p.weight*(1.-p.alpha);
        }
        for(int i=0;i<=foot[s];i++){
            const double normal=gradient[2*edge(s,i)+1]*(s?-1.:1.);
            fn[i]=normal/weights[i];total+=normal;
        }
        forceResidual=max(forceResidual,magnitude(total-load)/max(1.,load));
        double area=PI*(sq(point[edge(s,foot[s])].x.r)-sq(point[edge(s,0)].x.r));
        double offset=(load-total)/area;
        for(int it=0;it<foot[s];it++){
            double sum=0,active=0;
            for(int i=0;i<foot[s];i++){
                const Contact &c=face[s][i];
                double p=fn[i]*c.alpha+fn[i+1]*(1.-c.alpha)+offset;
                traction[s][i]=max(0.,p);sliding[s][i]=c.gap;
                sum+=c.weight*traction[s][i];if(p>0)active+=c.weight;
                contactLow=min(contactLow,p);
            }
            if(magnitude(sum-load)<.000001)break;
            offset+=(load-sum)/max(.001,active);
        }
    }
}
#include "steel-volume.h"
inline void move(double depth){
    if(depth<=0)return;
    double radial=2.*h/depth*(__builtin_sqrt(h/(h-depth))-1.);
    for(int i=0;i<nodes;i++){
        point[i].x.r+=v[2*i]*depth*radial;
        point[i].x.z+=v[2*i+1]*depth;
    }
    h-=depth;
    for(int pass=0;pass<5;pass++){
        // Rollover: previously lateral material acquires normal support and
        // tangential friction as it folds onto a tool. It remains on that
        // face for subsequent upsetting. Both dies are treated independently.
        for(int s=0;s<2;s++){
#if defined(PRESS_RING)
            // A rolled knuckle may touch before the intervening edge.
            // Find the full attached lip before the volume correction.
            for(int wall=0;wall<(initialBore>0.?2:1);wall++){
                int first=wall?inside[s]:active[s]-nr;
                int last=first;
                double limit=0.;
                for(int j=first+1;j<nz/2;j++){
                    const int k=rawEdge(s,wall?-j:nr+j);
                    double gap=s?h-point[k].x.z:point[k].x.z;
                    if(gap<=.000002){
                        last=j;
                        bridgeGap=max(bridgeGap,limit);
                    }
                    limit=max(limit,gap);
                }
                for(int j=first+1;j<=last&&active[s]+inside[s]<capacity;j++){
                    const int k=rawEdge(s,wall?-j:nr+j);
                    if(wall)inside[s]++;else active[s]++;
                    point[k].x.z=s?h:0.;
                    v[2*k+1]=s?-1.:0.;
                }
            }
#else
            while(active[s]+inside[s]<capacity&&active[s]-nr<nz/2-1){
                int k=rawEdge(s,active[s]+1);
                double gap=s?h-point[k].x.z:point[k].x.z;
                if(gap>.000002)break;
                active[s]++;
                point[k].x.z=s?h:0.;
                v[2*k+1]=s?-1.:0.;
            }
            while(initialBore>0.&&active[s]+inside[s]<capacity&&inside[s]<nz/2-1){
                int k=rawEdge(s,-inside[s]-1);
                double gap=s?h-point[k].x.z:point[k].x.z;
                if(gap>.000002)break;
                inside[s]++;
                point[k].x.z=s?h:0.;
                v[2*k+1]=s?-1.:0.;
            }
#endif
        }
        if(volumeStep::project()<2.e-11)break;
    }
    double total=0;
    minimumJac=1.e10;
    for(int j=0;j<nz;j++)for(int i=0;i<nr;i++){
        const double vol=ring(idx(i,j));
        total+=vol;
        const double ratio=vol/cell[i+nr*j].volume;
        minimumJac=min(minimumJac,ratio);
        volumeError=max(volumeError,magnitude(1.-ratio));
    }
    projection=__builtin_sqrt(initialVolume/total);
    for(auto &p:point)p.x.r*=projection;
}
}
