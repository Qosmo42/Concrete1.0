// Incremental, quasi-static axisymmetric indentation. SI-derived units:
// coordinates in mm, forces in N, stresses in MPa, energies in N mm.
// A Q4 revolved through 2pi has four finite-strain integration points.
// The internal state at each point is inverse plastic stretch and accumulated
// equivalent plastic strain. All Newton trials in an increment share the
// same committed state. Metrology is only for this numerical experiment.
#define ACCELERATE_NEW_LAPACK
#include <Accelerate/Accelerate.h>
#include <algorithm>
#include <array>
#include <cassert>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <limits>
#include <vector>
#include <chrono>
using std::array;
using std::vector;
using std::min;
using std::max;
using std::abs;
using std::sqrt;
using V=vector<double>;
const double circlePi=3.141592653589793;
constexpr double R=12.7,H=15.61,outer=20.43;
double config(const char* key,double value){
    if(const char* p=std::getenv(key))return std::atof(p);
    return value;
}
struct Metal {
    double E=config("ELASTIC",117000.),nu=.343;
    double G=E/(2*(1+nu)),K=E/(3*(1.-2.*nu));
    double Y=config("YIELD",69.),S=config("SAT",339.),b=config("VOCE",4.23);
    double yield(double ep)const{return S-(S-Y)*std::exp(-b*ep);}
    double hardening(double ep)const{return b*(S-yield(ep));}
    double work(double ep,double step)const{return S*step+(S-yield(ep))*std::expm1(-b*step)/b;}
} Cu;
struct State {
    double a=1,b=0,c=0,d=1,h=1,ep=0;
};
struct Jet {
    double g[8]{},K[8][8]{},psi=0,plastic=0;
};
struct GaussSite{
    double r[4],z[4],t[4],w;
    State last;
};
struct Cell{
    GaussSite pt[4];
    int idx[8];
    double V0=0;
};
struct Stats{
    double load=0,reaction=0,volume=0,Wp=0,elastic=0,slip=0,maxEp=0,mean=.0,low=10,dist=0;
};

// Spectral radial return on logarithmic elastic strain. The consistent
// Hessian includes rotations of both sets of principal directions.
template<bool tangent,bool commit>
bool distort(GaussSite& q,const double* x,Jet& jet,Stats& stats,double& J,double* dJ,double HJ[8][8]){
    const State a=q.last;
    double rr=0,ry=0,yr=0,yy=0,tt=0;
    for(int j=0;j<4;j++){
        rr+=x[2*j]*q.r[j];ry+=x[2*j]*q.z[j];
        yr+=x[2*j+1]*q.r[j];yy+=x[2*j+1]*q.z[j];
        tt+=x[2*j]*q.t[j];
    }
    const double area=rr*yy-ry*yr;
    J=tt*area;
    if(J<.205||tt<.27||!std::isfinite(J))return false;
    const double F0=rr*a.a+ry*a.c,F1=rr*a.b+ry*a.d;
    const double F2=yr*a.a+yy*a.c,F3=yr*a.b+yy*a.d;
    const double angle=.5*std::atan2(2.*(F0*F1+F2*F3),F0*F0+F2*F2-F1*F1-F3*F3);
    const double c=std::cos(angle),s=std::sin(angle);
    const double u0=F0*c+F1*s,u1=F2*c+F3*s;
    const double l0=sqrt(u0*u0+u1*u1),l1=(F0*F3-F1*F2)/l0,l2=tt*a.h;
    const double e0=std::log(l0),e1=std::log(l1),e2=std::log(l2),mean=(e0+e1+e2)/3.;
    const double d[3]={e0-mean,e1-mean,e2-mean};
    double radius=sqrt(d[0]*d[0]+d[1]*d[1]+d[2]*d[2]);
    const double trial=std::sqrt(6.)*Cu.G*radius;
    const double flow=Cu.yield(a.ep);
    double gamma=0;
    if(trial>flow){
        gamma=(trial-flow)/(3.*Cu.G+Cu.hardening(a.ep));
        for(int i=0;i<5;i++){
            double y=Cu.yield(a.ep+gamma);
            double residual=trial-3.*Cu.G*gamma-y;
            if(abs(residual)<1.e-11)break;
            gamma+=residual/(3.*Cu.G+Cu.b*(Cu.S-y));
        }
    }
    double loss=std::sqrt(1.5)*gamma;
    const double n0=max(1.e-29,radius);
    double n[3]={d[0]/n0,d[1]/n0,d[2]/n0};
    double work=Cu.work(a.ep,gamma);
    double psi=Cu.G*(radius-loss)*(radius-loss);
    jet.psi+=q.w*(work+psi);
    jet.plastic+=q.w*work;
    if constexpr(commit){
        stats.maxEp=max(stats.maxEp,a.ep+gamma);
        stats.low=min(stats.low,J);
        stats.dist=max(stats.dist,max({l0,l1,l2})/min({l0,l1,l2}));
        // Fp^{-1}_{k+1}=Fp^{-1}_k V exp(-Dgamma N) V^T in the
        // intermediate configuration. The determinant stays one.
        double h0=std::exp(-loss*n[0]),h1=std::exp(-loss*n[1]);
        double x0=h0*c*c+h1*s*s,x1=(h0-h1)*s*c,x2=h0*s*s+h1*c*c;
        q.last={a.a*x0+a.b*x1,a.a*x1+a.b*x2,a.c*x0+a.d*x1,a.c*x1+a.d*x2,
                a.h*std::exp(-loss*n[2]),a.ep+gamma};
    }
    if constexpr(!tangent)return true;
    double us=u1/l0,uc=u0/l0;
    double B[8][5],da[8],hoop[8];
    for(int j=0;j<4;j++){
        double gr=q.r[j]*a.a+q.z[j]*a.c,gy=q.r[j]*a.b+q.z[j]*a.d;
        double dr=c*gr+s*gy,dz=c*gy-s*gr;
        double* x0=B[2*j];double* x1=B[2*j+1];
        x0[0]=uc*dr;x0[1]=-us*dz;x0[2]=q.t[j]*a.h;
        x0[3]=uc*dz-us*dr;x0[4]=uc*dz+us*dr;
        x1[0]=us*dr;x1[1]=uc*dz;x1[2]=0;
        x1[3]=us*dz+uc*dr;x1[4]=us*dz-uc*dr;
        da[2*j]=q.r[j]*yy-q.z[j]*yr;da[2*j+1]=q.z[j]*rr-q.r[j]*ry;
        hoop[2*j]=q.t[j];hoop[2*j+1]=0.;
    }
    // The symmetric and skew modes in the 2D SVD basis. Handle the
    // removable singularity at equal singular values by the analytic limit.
    double tang=2.*Cu.G*(gamma>0.?1.-loss/n0:1.);
    double H=Cu.hardening(a.ep+gamma);
    double slope=gamma>0.?2.*Cu.G*H/(3.*Cu.G+H):2.*Cu.G;
    double C[3][3],lambda[3]={l0,l1,l2},g[3];
    for(int k=0;k<3;k++){
        double stress=tang*d[k];
        g[k]=stress/lambda[k];
        for(int j=0;j<3;j++){
            double M=tang*((j==k)-1./3.)+(slope-tang)*n[k]*n[j];
            C[k][j]=(M-((k==j)?stress:0.))/(lambda[k]*lambda[j]);
        }
    }
    double sym=.5*(abs(l0-l1)>1.e-8?(g[0]-g[1])/(l0-l1):C[0][0]-C[0][1]);
    double skew=.5*(g[0]+g[1])/(l0+l1);
    for(int i=0;i<8;i++){
        dJ[i]=tt*da[i]+area*hoop[i];
        double t[5];
        for(int j=0;j<3;j++)t[j]=C[j][0]*B[i][0]+C[j][1]*B[i][1]+C[j][2]*B[i][2];
        t[3]=sym*B[i][3];t[4]=skew*B[i][4];
        jet.g[i]+=q.w*(g[0]*B[i][0]+g[1]*B[i][1]+g[2]*B[i][2]);
        for(int j=0;j<=i;j++){
            double b=0.;
            for(int k=0;k<5;k++)b+=B[j][k]*t[k];
            jet.K[i][j]+=q.w*b;
            int r=i/2,z=j/2;
            double cross=q.r[r]*q.z[z]-q.z[r]*q.r[z];
            HJ[i][j]=hoop[i]*da[j]+hoop[j]*da[i]+tt*((j&1)-(i&1))*cross;
        }
    }
    return true;
}

const double beta=config("STABILIZE",.006);
// Project dilatation to the exact individual cell volume to reduce
// volumetric locking in the nearly incompressible flow. A small positive
// weight of the full integral controls unresolved deformation gradients.
template<bool tangent,bool commit>
bool element(Cell& cell,const double* x,Jet& jet,Stats& stats){
    double J=0,dJ[8]{},H[8][8]{};
    for(auto& q:cell.pt){
        double g[8],K[8][8],j;
        if(!distort<tangent,commit>(q,x,jet,stats,j,g,K))return false;
        J+=q.w*j;
        double penalty=beta*Cu.K*q.w;
        jet.psi+=.5*penalty*(j-1.)*(j-1.);
        if constexpr(tangent)for(int k=0;k<8;k++){
            dJ[k]+=q.w*g[k];
            jet.g[k]+=penalty*(j-1.)*g[k];
            for(int l=0;l<=k;l++){
                H[k][l]+=q.w*K[k][l];
                jet.K[k][l]+=penalty*((j-1.)*K[k][l]+g[k]*g[l]);
            }
        }
    }
    double strain=J/cell.V0-1.;
    double bulk=Cu.K*(1.-beta);
    jet.psi+=.5*bulk*cell.V0*strain*strain;
    if constexpr(tangent)for(int i=0;i<8;i++){
        jet.g[i]+=bulk*strain*dJ[i];
        for(int j=0;j<=i;j++)jet.K[i][j]+=bulk*(strain*H[i][j]+dJ[i]*dJ[j]/cell.V0);
    }
    stats.mean=max(stats.mean,abs(strain));
    stats.volume+=J;
    stats.Wp+=jet.plastic;stats.elastic+=jet.psi-jet.plastic;
    return true;
}

Cell revolved(int i,int j,int nz,double X0,double X1,double Y0,double Y1){
    Cell cell;
    for(int k=0;k<4;k++){
        int n=(i+(k&1))*(nz+1)+j+(k>>1);
        cell.idx[2*k]=2*n;cell.idx[2*k+1]=2*n+1;
    }
    double dx=X1-X0,dy=Y1-Y0;
    for(int m=0;m<4;m++){
        GaussSite& q=cell.pt[m];
        double a=.5+((m&1)-.5)/sqrt(3.),b=.5+((m>>1)-.5)/sqrt(3.);
        double rho=X0+a*dx;
        q.w=2*circlePi*rho*dx*dy*.25;
        cell.V0+=q.w;
        for(int k=0;k<4;k++){
            double x=k&1?a:1.-a,y=k>>1?b:1.-b;
            q.r[k]=(k&1?1.:-1.)*y/dx;q.z[k]=(k>>1?1.:-1.)*x/dy;
            q.t[k]=x*y/rho;
        }
    }
    return cell;
}

#ifndef ONLY_ELEMENT
struct LowerBand {
    int count,width;
    V data;
    void init(int n,int m){count=n;width=m+1;data.resize(n*width);}
    void zero(){std::fill(data.begin(),data.end(),0.);}
    double& at(int y,int x){
        assert(0<=y-x&&y-x<width);
        return data[width*x+y-x];
    }
    void suppress(int x){
        for(int j=max(0,x-width+1);j<x;j++)at(x,j)=0.;
        for(int j=x+1;j<min(count,x+width);j++)at(j,x)=0.;
        at(x,x)=1.;
    }
    bool descend(V& out,const V& load,double shift){
        V A=data;
        if(shift>0)for(int i=0;i<count;i++)A[i*width]+=shift;
        out=load;
        __LAPACK_int n=count,k=width-1,cols=1,pitch=width,ok=0;
        char flag='L';
        dpbsv_(&flag,&n,&k,&cols,A.data(),&pitch,out.data(),&n,&ok);
        return !ok;
    }
};
struct Contact {
    double area,normal=0,shear=0,past=0,gap=0;
    int id;
    bool top;
    double bound=0.;
};
const double stiffness=config("PENALTY",2240000.);
const double topMu=config("UPPER",.107),lowMu=config("BASE",.183);
const double shearStiffness=config("TANGENT",232000.);
const double cap=.417*Cu.S;
const bool verbose=config("DIAG",0.);
struct Problem{
    int nr,nz,nd,sub;
    vector<Cell> mesh;
    vector<Contact> contact;
    LowerBand A;
    V origin,current,load,step,rTrial;
    double volume=0.,sink=0.,previous=0.;
    Stats stats;
    int index(int i,int j)const{return 2*(i*(nz+1)+j);}
    Problem(int a,int b):nr(a),nz(b),nd(2*(nr+1)*(nz+1)){
        V r(nr+1),z(nz+1);
        for(int i=0;i<=nr;i++){
            double u=double(i)/nr;
            r[i]=outer*(.64*u+.36*u*u);
        }
        for(int j=0;j<=nz;j++){
            double u=1.-double(j)/nz;
            z[j]=H*(1.-.42*u-.58*u*u);
        }
        z[0]=0.;
        A.init(nd,2*nz+5);
        origin.resize(nd);load.resize(nd);step.resize(nd);rTrial.resize(nd);
        for(int i=0;i<=nr;i++){
            for(int j=0;j<=nz;j++){
                origin[index(i,j)]=r[i];origin[index(i,j)+1]=z[j];
                if(i<nr&&j<nz){
                    mesh.push_back(revolved(i,j,nz,r[i],r[i+1],z[j],z[j+1]));
                    volume+=mesh.back().V0;
                }
            }
            double lo=(r[i]+r[max(0,i-1)])*.5,hi=(r[i]+r[min(nr,i+1)])*.5;
            double area=circlePi*(hi*hi-lo*lo);
            // Alternate the upper and lower boundaries in radial order.
            contact.push_back({area,0.,0.,0.,0.,index(i,nz),true});
            contact.push_back({area,0.,0.,0.,0.,index(i,0),false});
        }
        current=origin;
    }

template<bool tangent,bool commit>
    double boundary(const V& x,double depth,Stats& st){
        double energy=0;
        for(auto& c:contact){
            int i=c.id;
            double r=x[i],z=x[i+1],a=c.area;
            double nx=0.,ny=1.,tx=1.,ty=0.,length=1.,delta=0.;
            double gap=z;
            double b0=0.,b1=0.;
            if(c.top){
                double d=H+R-depth-z;
                length=sqrt(r*r+d*d);
                gap=length-R;
                nx=r/length;ny=-d/length;
                double g=R/length;
                tx=-ny*g;ty=nx*g;
                delta=R*(std::atan2(r,d)-std::atan2(current[i],H+R-previous-current[i+1]));
                b0=2.*g*nx*ny/length;
                b1=g*(ny*ny-nx*nx)/length;
            }else delta=r-current[i];
            double pressure=stiffness*max(0.,-gap);
            // Incremental elastic stick / rate-independent Coulomb slip.
            // The friction bound is a fixed point at the CURRENT pressure.
            // Keeping it fixed within a Newton trial preserves symmetry.
            double limit=c.bound;
            double trial=c.shear+shearStiffness*delta;
            double friction=std::clamp(trial,-limit,limit);
            double df=abs(trial)<limit?shearStiffness:0.;
            double dist=(trial-friction)/shearStiffness;
            double slide=limit*abs(dist);
            double storage=.5*(pressure*pressure/stiffness+friction*friction/shearStiffness);
            energy+=a*(storage+slide);
            st.elastic+=a*storage;
            st.slip+=a*slide;
            if(c.top)st.load+=a*(friction*ty-pressure*ny);
            else st.reaction+=a*pressure;
            if constexpr(commit){
                c.normal=pressure;c.gap=gap;c.past=dist;c.shear=friction;
            }
            if constexpr(!tangent)continue;
            load[i]+=a*(nx*pressure-tx*friction);
            load[i+1]+=a*(ny*pressure-ty*friction);
            double slope=gap<=0.?stiffness:0.;
            double curv=c.top?pressure/length:0.;
            A.at(i,i)+=a*(slope*nx*nx-curv*ny*ny+df*tx*tx+friction*b0);
            A.at(i+1,i)+=a*((slope+curv)*nx*ny+df*tx*ty+friction*b1);
            A.at(i+1,i+1)+=a*(slope*ny*ny-curv*nx*nx+df*ty*ty-friction*b0);
        }
        return energy;
    }
    template<bool tangent,bool commit=false>
    double compute(const V& x,double depth,Stats& st){
        st={};
        if constexpr(tangent){
            std::fill(load.begin(),load.end(),0.);
            A.zero();
        }
        double potential=boundary<tangent,commit>(x,depth,st);
        for(auto& cell:mesh){
            double v[8];
            for(int k=0;k<8;k++)v[k]=x[cell.idx[k]];
            Jet jet;
            if(!element<tangent,commit>(cell,v,jet,st))return 1.e80;
            potential+=jet.psi;
            if constexpr(tangent)for(int j=0;j<8;j++){
                int id=cell.idx[j];
                load[id]-=jet.g[j];
                for(int i=0;i<=j;i++)A.at(max(id,cell.idx[i]),min(id,cell.idx[i]))+=jet.K[j][i];
            }
        }
        if constexpr(tangent)for(int j=0;j<=nz;j++){
            A.suppress(2*j);load[2*j]=0.;
        }
        return potential;
    }
    int iterations=0;
    double largest=0;
    bool update(double target){
        V y=current;
        Stats st;
        int blocked=0;
        for(auto& c:contact)c.bound=min(cap,(c.top?topMu:lowMu)*c.normal);
        double tolerance=1.75;
        for(int j=0;j<106;j++){
            double energy=compute<true>(y,target,st);
            if(!std::isfinite(energy)||energy>1.e59)return false;
            double peak=0.;
            for(double f:load)peak=max(peak,abs(f));
            if(verbose)std::fprintf(stderr,"Newton %.7f %d psi %.9g residual %.5g F %.3f R %.3f",target,j,energy,peak,st.load,st.reaction);
            double threshold=.00031+abs(st.load)*1.55e-9;
            if(peak<max(tolerance,threshold)){
                double err=0;
                for(auto& c:contact){
                    int i=c.id;
                    double z=y[i+1],d=H+R-target-z,r=y[i];
                    double gap=c.top?sqrt(d*d+r*r)-R:z;
                    double bound=min(cap,(c.top?topMu:lowMu)*stiffness*max(0.,-gap));
                    double trial=c.shear+shearStiffness*(c.top?
                        R*(std::atan2(r,d)-std::atan2(current[i],H+R-previous-current[i+1])):
                        r-current[i]);
                    double change=abs(min(abs(trial),bound)-min(abs(trial),c.bound));
                    err=max(err,c.area*change);
                    c.bound=bound;
                }
                tolerance=min(.6,tolerance*.45);
                if(peak>threshold||err>threshold*.02){
                    if(verbose)std::fprintf(stderr," friction %.6g\n",err);
                    tolerance=min(.6,max(tolerance,err*.3));
                    if(peak>threshold&&err<peak*.16)tolerance=0.;
                    continue;
                }
                if(verbose)std::fprintf(stderr," ok\n");
                compute<false,true>(y,target,stats);
                current.swap(y);
                previous=target;iterations+=j;largest=peak;
                return true;
            }
            double shift=0.;
            int retry=0;
            while(!A.descend(step,load,shift)){
                if(++retry>15)return false;
                shift=retry==1?4.:shift*4.;
            }
            double power=0.,distance=0.;
            for(int k=0;k<nd;k++){
                power+=step[k]*load[k];
                distance=max(distance,abs(step[k]));
            }
            if(!(power>0.)||!std::isfinite(power))return false;
            double fraction=min(1.,.31/distance);
            for(int search=0;search<28;search++){
                for(int k=0;k<nd;k++)rTrial[k]=y[k]+fraction*step[k];
                Stats tmp;
                double after=compute<false>(rTrial,target,tmp);
                if(std::isfinite(after)&&after<=energy-.00081*fraction*power+3.e-12*max(1.,energy))break;
                fraction*=.5;
            }
            if(verbose)std::fprintf(stderr," peak step %g shift %g take %g\n",distance,shift,fraction);
            if(fraction<1.e-7)return false;
            if(fraction<.00006){if(++blocked>=5)return false;}else blocked=0;
            y.swap(rTrial);
        }
        return false;
    }

double W=0.,work=0.,drag=0.,lastLoad=0.,oldDepth=0.;
    int indexOut=0;
    void save(FILE* out,int phase){
        const Stats& s=stats;
        W+=s.Wp;drag+=s.slip;
        work+=.5*(lastLoad+s.load)*(previous-oldDepth);
        lastLoad=s.load;oldDepth=previous;
        double edge=0.,high=-1e8,maxP=0.,width=0.;
        for(auto& c:contact){
            if(c.top){
                high=max(high,current[c.id+1]-H);
                if(c.normal>.01)edge=current[c.id];
                maxP=max(maxP,c.normal);
            }
        }
        for(int j=0;j<=nz;j++)width=max(width,current[index(nr,j)]-outer);
        // Binary snapshots contain the body and local surface history.
        double header[]={previous,s.load,s.reaction,work,W,drag,s.elastic,s.volume,s.maxEp,s.mean,s.low,edge,high,width,maxP,
            largest,double(phase),double(iterations)};
        std::fwrite(header,sizeof(double),std::size(header),out);
        std::fwrite(current.data(),sizeof(double),nd,out);
        for(auto& p:contact){
            double q[]={p.normal,p.shear,p.past,p.gap};
            std::fwrite(q,sizeof(double),4,out);
        }
        for(auto& c:mesh)for(int i=0;i<4;i++)std::fwrite(&c.pt[i].last.ep,sizeof(double),1,out);
        ++indexOut;
        if(indexOut<7||indexOut%10==0||phase>0){
            printf("%4d d %8.5f  load %8.2f kN eq %.4g edge %5.2f top %6.3f width %6.3f ep %.3f dJ %.4f low %.3f  balance %.5f\n",
               indexOut,previous,s.load*.001,s.load-s.reaction,edge,high,width,s.maxEp,s.mean,s.low,(work-W-drag-s.elastic)/max(1.,work));
            fflush(stdout);fflush(out);
        }
    }
};

int release(Problem& p,FILE *out,double limit){
    double step=min(limit,.0007);
    while(p.lastLoad>.021){
        if(p.update(p.previous-step)){
            p.save(out,1);
            step=min(limit,step*1.52);
        }else{
            step*=.36;
            if(step<1.e-6)return 8;
        }
    }
    return 0;
}
int main(int argc,char** argv){
    if(argc<4)return 2;
    int n=std::atoi(argv[2]),m=std::atoi(argv[3]);
    if(n<4||n>224||m<4||m>128)return 3;
    FILE* out=std::fopen(argv[1],"wb");
    if(!out)return 4;
    int dims[]={n,m};
    std::fwrite(dims,sizeof(int),2,out);
    std::printf("Indentation mesh %dx%d, %.2f MPa to %.2f MPa b %.3f E %.3f mu %.3f %.3f\n",n,m,Cu.Y,Cu.S,Cu.b,Cu.E,topMu,lowMu);
    auto start=std::chrono::steady_clock::now();
    Problem p(n,m);
    double total=config("DEPTH",5.54),rate=config("STEP",.031),limit=config("LIMIT",188000.);
    double step=min(rate,.0016);
    int paths=int(config("PATHS",0)),next=1;
    p.update(0.);
    p.save(out,0);
    while(p.previous<total-1.e-7&&p.lastLoad<limit){
        double depth=paths?total*pow(next/double(paths),1.86):total;
        if(p.update(min({depth,total,p.previous+step}))){
            p.save(out,0);
            if(paths&&p.previous>depth-1.e-8){
                Problem b=p;
                char name[1024];std::snprintf(name,sizeof(name),"%s.%d",argv[1],next);
                FILE* f=std::fopen(name,"wb");
                if(!f)return 4;
                std::fwrite(dims,sizeof(int),2,f);
                b.stats.Wp=b.stats.slip=0.;
                b.save(f,0);
                int code=release(b,f,min(.00162,.000092+.00191*sqrt(depth/total)));
                fclose(f);
                if(code)return code;
                ++next;
            }
            step=min(rate,step*1.33);
        }else{
            step*=.43;
            std::fprintf(stderr,"retry at %g step %g\n",p.previous,step);
            if(step<.000002)return 7;
        }
    }
    if(int code=release(p,out,.00185))return code;
    fclose(out);
    double time=std::chrono::duration<double>(std::chrono::steady_clock::now()-start).count();
    printf("done %d solves %d Newton in %.4f sec, balance %.6f J to %.6f J\n",p.indexOut,p.iterations,time,p.work*.001,(p.W+p.drag+p.stats.elastic)*.001);
}
#endif
