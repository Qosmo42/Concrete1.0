#pragma once
#include "mint-block.h"
namespace mint::relief {
// A patch spans one annulus of the bulk solid. Its material quadrature
// points pass under the die as the metal moves radially. At each point
// q = lambda - p is the deviatoric pressure driving the local height.
// lambda enforces zero net movement of material out of the patch.
// A serial contact compliance represents elastic shortening of the tool.
struct MaterialPoint{
    float x,z;
    float history,hard,span,soft;
};
struct Sample{
    double clearance,slope,draft,p,curve;
    double limit,bound,shift;
    double coef,flex,stiff;
    double permanent,volume,elastic,increment,error;
};
struct Row{
    int start,n,ring;
    double t,x;
};
struct Patch{
    int first,last,begin,end;
    double area,estimate,prev,stiffness,slip,dr,p,wear,hard,moment;
    Stop friction;
};
static MaterialPoint data[capacity];
static Sample samples[capacity];
static Row row[NR*18];
static Patch patch[NR];
static int lines,reference;
static double flatWeight,refWidth,meanDepth;
inline double level(int a,int b){return die[a+side*b]*(depth/255.);}
struct Cut{double h,t,k;};
inline Cut tool(double r,double x,double z){
    // Tensor-product quadratic B-splines, C1 across pixel boundaries.
    // Compute the first and second derivatives along each ray.
    const double scale=.5*side/maskRadius;
    const double xx=r*scale*x+.5*side,zz=r*scale*z+.5*side;
    const int a=int(xx),b=int(zz);
    if(a<1||a>=side-1||b<1||b>=side-1)return {};
    const double s=xx-a-.5,v=zz-b-.5;
    const double kr=.5*sq(.5-s),kc=.5*sq(.5+s);
    const double kz=.5*sq(.5-v),kw=.5*sq(.5+v);
    double H[3],X[3],R[3];
    for(int j=0;j<3;j++){
        const auto p=die+(b+j-1)*side+a;
        const double l=double(p[-1])-p[0],u=double(p[1])-p[0];
        H[j]=p[0]+kr*l+kc*u;
        X[j]=s*(u+l)+.5*(u-l);
        R[j]=u+l;
    }
    const double p=H[0]-H[1],q=H[2]-H[1];
    const double dx=X[1]+kz*(X[0]-X[1])+kw*(X[2]-X[1]);
    const double dz=v*(p+q)+.5*(q-p);
    const double dxx=R[1]+kz*(R[0]-R[1])+kw*(R[2]-R[1]);
    const double dxz=v*(X[2]+X[0]-2.*X[1])+.5*(X[2]-X[0]);
    const double dzz=p+q;
    const double Y=depth/255.;
    return {Y*(H[1]+kz*p+kw*q),Y*scale*(x*dx+z*dz),
            Y*scale*scale*(x*x*dxx+z*z*dzz+2.*x*z*dxz)};
}
inline void direction(double t,float &x,float &z){
    int k=int(t*4.+.5);
    const double a=tau*(t-.25*k),q=-a*a;
    const double s=a*(1.+q*(1./6.+q*(1./120.+q*(1./5040.+q*(1./362880.+q/39916800.)))));
    const double c=1.+q*(.5+q*(1./24.+q*(1./720.+q*(1./40320.+q/3628800.))));
    x=k&1?(k&2?-c:c):(k&2?-s:s);
    z=k&1?(k&2?s:-s):(k&2?-c:c);
}
inline bool init(int around){
    dots=lines=0;meanDepth=0.;
    for(int i=0;i<nr;i++){
        Patch &p=patch[i];p={};p.first=dots;p.begin=lines;
        const double r0=point[at(i)].start.r,r1=point[at(i+1)].start.r;
        const double s=.5*(r1+r0)/R;
        const int count=max(16,(int(around*s)+4)/8*8);
        for(int j=0;j<micro;j++){
            if(dots+count>capacity)return false;
            const double h=(j+.5)/micro;
            const double rad=root(sq(r0)+(sq(r1)-sq(r0))*h);
            const double t=(rad-r0)/(r1-r0);
            row[lines]={dots,count,i,t,rad};
            for(int k=0;k<count;k++){
                MaterialPoint &v=data[dots];v={};
                direction((k+.5*(lines&1))/count,v.x,v.z);
                v.soft=1.f;
                dots++;
            }
            lines++;
        }
        p.end=lines;p.last=dots;
    }
    return true;
}
inline void properties(){
    for(int i=0;i<nr;i++){
        auto &p=patch[i];
        const auto &mat=cells[nz*(i+1)-1];
        // Preceding strain sets the incremental flow stress. The two
        // sides of a free surface have different extrusion constraints.
        p.hard=flow(mat.plastic);
        for(int k=p.first;k<p.last;k++){
            auto &v=data[k];auto &a=samples[k];
            const double L=max(.04,double(v.span));
            const double base=p.hard;
            const double X=formFactor*(base+.53*hardening*root(v.hard))*(1.+.026*(.32/L))*v.soft;
            a.limit=X*1.127;
            a.bound=X*.458;
            a.coef=1.46*L/E;
            const double slope=(233./root(1.+11.*v.hard)+71.)*formFactor;
            a.flex=a.coef+L/slope;
            a.stiff=1./(a.coef+1./pressureK);
        }
    }
}
inline double travelRange(const MaterialPoint &v,double r,double h){
    const double target=max(.0017,h*.65);
    if(h<.0017)return .354;
    double s=.041;
    while(s<.76){
        const double dx=s*v.z,dz=-s*v.x;
        int left=0;
        for(int side=-1;side<=1;side+=2){
            left+=tool(r+s*side,v.x,v.z).h<target;
            left+=tool(1.,r*v.x+side*dx,r*v.z+side*dz).h<target;
        }
        if(left)return min(.755,s*(left>=3?1.15:1.5)+.043);
        s*=1.61;
    }
    return .84;
}
inline double spanAt(double x,double z){
    const int w=side>>1;
    const double scale=.5*w/maskRadius;
    const double u=x*scale+.5*w-.5,v=z*scale+.5*w-.5;
    const int a=int(u),b=int(v);
    if(a<0||a>=w-1||b<0||b>=w-1)return .354;
    const auto h=distances+a+b*w;
    const double p=u-a,r=v-b;
    return ((1.-r)*(h[0]+p*(h[1]-h[0]))+r*(h[w]+p*(h[w+1]-h[w])))/300.;
}
inline void start(){
    // Sample a cross aligned with the flow at each position on the
    // die. Store feature widths at half the image resolution in units
    // of 1/300 mm. Material points advect through this field.
    const int w=side>>1;
    for(int i=0;i<w;i++)for(int j=0;j<w;j++){
        const double x=(2.*(i+.5)/w-1.)*maskRadius,z=(2.*(j+.5)/w-1.)*maskRadius;
        const double r=root(x*x+z*z);
        const double h=r<maskRadius?tool(1.,x,z).h:0.;
        double s=.354;
        if(h>=.0017){
            MaterialPoint t={float(x/max(.000001,r)),float(z/max(.000001,r)),0,0,0,0};
            s=travelRange(t,r,h);
            const double u=limit((h-.0017)/.011,0.,1.);
            s=.354+u*(s-.354);
        }
        distances[i+w*j]=int(300.*s+.5);
    }
    for(int j=0;j<lines;j++){
        const Row &u=row[j];
        for(int i=u.start;i<u.start+u.n;i++){
            auto &v=data[i];
            v.span=spanAt(u.x*v.x,u.x*v.z);
        }
    }
}
struct Layer{
    double p,elastic,plastic,direct,support,mobility;
};
inline Layer evaluate(int k,double pressure){
    const auto &a=samples[k];
    const double c=1./pressureK;
    // pressure = patch constraint. Either the surface is clear,
    // or q is the scalar return that closes the measured gap.
    const double H=a.clearance+c*pressure;
    double q=H*a.stiff;
    const double start=limit(q,-a.bound,a.limit);
    const bool plastic=q!=start;
    double K=a.stiff;
    if(plastic){K=1./(a.flex+c);q=start+(H-start*(a.coef+c))*K;}
    const bool bound=pressure>q;
    q=min(pressure,q);
    const double P=pressure-q;
    const double extra=(q-limit(q,-a.bound,a.limit))*(a.flex-a.coef);
    return {P,a.coef*q,extra,bound?K:0.,bound?1.-c*K:0.,
        bound?c*(1.-c*K):extra?a.flex:a.coef};
}
inline double pressure(Patch &patch,double &error){
    double x=patch.estimate,lo=-2.e5,hi=2.e5;
    int n=0;
    while(n++<23){
        double r=0.,m=0.;
        for(int k=patch.first;k<patch.last;k++){
            const auto t=evaluate(k,x);
            r+=t.plastic+t.elastic+double(data[k].history);
            m+=t.mobility;
        }
        error=r/(patch.last-patch.first);
        if(mag(error)<2.e-10||hi-lo<.000017)break;
        if(r>0.)hi=x;else lo=x;
        const double y=x-r/max(1.e-20,m);
        x=y>=lo&&y<=hi?y:.5*(lo+hi);
    }
    fluidSolves+=n;
    patch.estimate=x;return x;
}
struct Contact{
    int id[4];
    double reaction[5],matrix[5][5],maxP,normal,area,lost;
};
template<bool tangent>inline bool face(int i,Contact &out){
    auto &p=patch[i];
    const int lo=at(i),hi=at(i+1);
    const auto &a=point[lo],&b=point[hi];
    const double area=pi*(sq(b.q.r)-sq(a.q.r));
    if(!(area>0.))return false;
    const double da=area/(p.last-p.first);
    p.area=area;
    out={};out.id[0]=2*lo;out.id[1]=2*lo+1;out.id[2]=2*hi;out.id[3]=2*hi+1;
    for(int j=p.begin;j<p.end;j++){
        const Row &u=row[j];
        const double r=a.q.r+(b.q.r-a.q.r)*u.t;
        const double e=H-ram-(a.q.z+(b.q.z-a.q.z)*u.t);
        for(int k=u.start;k<u.start+u.n;k++){
            const auto &v=data[k];
            auto &t=samples[k];
            const Cut c=tool(r,v.x,v.z);
            t.clearance=e+c.h-v.history;
            t.draft=c.h;t.slope=c.t;t.curve=c.k;
        }
    }
    double err;
    const double q=pressure(p,err);
    balance.drift=max(balance.drift,mag(err));
    double m=0.,g[5]={};
    p.p=0.;
    for(int j=p.begin;j<p.end;j++){
        const Row &u=row[j];
        const double s=u.t,h=1.-u.t;
        // Accumulate scalar moments before the four FE nodes.
        double n=0.,nx=0.,y=0.,yx=0.,k=0.,kx=0.,kxx=0.;
        for(int v=u.start;v<u.start+u.n;v++){
            auto &t=samples[v];
            const auto l=evaluate(v,q);
            t.p=l.p;t.shift=l.elastic;t.increment=l.plastic;
            t.permanent=l.plastic+double(data[v].history);
            const double normal=t.p*da;
            t.volume=l.elastic+t.permanent;
            t.elastic=.5*(q-l.p)*l.elastic;
            if(tangent)m+=l.mobility*da;
            if(t.p<=0.)continue;
            out.maxP=max(out.maxP,t.p);out.area+=da;
            const double slope=t.slope;
            n+=normal;nx+=normal*slope;
            if(tangent){
                y+=da*l.support;yx+=da*l.support*slope;
                k+=l.direct*da;kx+=l.direct*da*slope;kxx+=l.direct*da*sq(slope)-relax*normal*t.curve;
            }
        }
        const double w[]={h,h,s,s,1.};
        for(int k0=0;k0<5;k0++){
            bool f=k0==0||k0==2;
            out.reaction[k0]+=w[k0]*(f?-nx:n);
            if(!tangent)continue;
            g[k0]+=w[k0]*(f?-yx:y);
            for(int k1=0;k1<=k0;k1++){
                bool b=k1==0||k1==2;
                out.matrix[k0][k1]+=w[k0]*w[k1]*(b==f?(b?kxx:k):-kx);
            }
        }
    }
    out.normal=out.reaction[4];p.p=out.normal;
    if(tangent)for(int a=0;a<5;a++)for(int b=0;b<=a;b++)out.matrix[a][b]+=g[a]*g[b]/max(m,1.e-19);
    return true;
}
static void commit(){
    for(int i=0;i<nr;i++){
        Patch &p=patch[i];
        const double da=p.area/(p.last-p.first);
        const int i0=at(i),i1=at(i+1);
        p.prev=p.estimate;
        for(int j=p.begin;j<p.end;j++){
            const Row &q=row[j];
            const double r=point[i0].q.r*(1.-q.t)+point[i1].q.r*q.t;
            for(int k=q.start;k<q.start+q.n;k++){
                MaterialPoint &v=data[k];
                const auto &a=samples[k];
                const double t=a.permanent,work=(p.prev-a.p)*a.increment;
                v.hard+=mag(a.increment)/v.span;
                v.history=t;
                balance.fluid+=da*work;
                balance.topElastic+=da*(a.elastic+.5*sq(a.p)/pressureK);
                balance.relief+=da*a.volume;
                const double remaining=max(0.,a.clearance-(a.shift+a.increment));
                balance.voidVolume+=da*remaining;
                balance.fill+=da*(a.draft-remaining);
                balance.land+=da*a.draft;
                balance.cold=max(balance.cold,mag(a.increment));
                balance.closure=max(balance.closure,max(0.,-a.clearance+a.shift+a.increment));
                const double u=r*v.x,z=r*v.z;
                v.span=spanAt(u,z);
                const double F=da*a.p;
                balance.bendingX+=z*F;balance.bendingZ+=u*F;
                if(a.p>balance.peakStress){
                    balance.peakStress=a.p;
                    balance.tipX=u;balance.tipZ=z;
                }
                const double inv=.5*pressureN/(Rdie+.12);
                const double x=limit(.5*(pressureN-1)+u*inv,0.,pressureN-1.00001);
                const double y=limit(.5*(pressureN-1)+z*inv,0.,pressureN-1.00001);
                const int ix=int(x),iy=int(y);
                const double f=x-ix,h=y-iy;
                auto image=faceMap+ix+pressureN*iy;
                image[0]+=float(F*(1.-f)*(1.-h));
                image[1]+=float(F*f*(1.-h));
                image[pressureN]+=float(F*(1.-f)*h);
                image[pressureN+1]+=float(F*f*h);
            }
        }
    }
}
}
