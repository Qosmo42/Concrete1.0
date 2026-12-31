#pragma once
#include "coil.h"
namespace coil {
struct Memory{V shear,normal;double F;};
static Memory scar[MAX][6];
struct Record{
    double bottom,area,seatSlip,wireSlip,clash,normalEnergy,strong,scratch,overlap,inner,twist;
    int contacts,seat,equiv,newTouches,strongId,slipId,nTrace;
    V here,where;
};
static Record rec;
static double squeezing[MAX],rub[MAX],burnish[MAX];
static constexpr double abscissa[4]={-.8611363116,-.3399810436,.3399810436,.8611363116};
static constexpr double weights[4]={.3478548451,.6521451549,.6521451549,.3478548451};
static double attached[MAX],landing,localized;
static int newborn,lead,footID;
static V sourcePoint,footAt;
static double strongest,birthWork;
inline void readFronts(){
    newborn=lead=footID=0;landing=localized=0.;footAt={};birthWork=strongest=0.;sourcePoint={};
}
struct Patch{
    int count,id[3];J point[3];V change;
    void surface(int i,double w,V arm){
        auto &x=X[i];
        id[count]=i;
        point[count++]={I(w),skew(arm).scaled(-1.)};
        change+=(x.x-x.start)*w+arm-x.orig.apply(x.R.reverse(arm));
    }
    void add(int i,int k,V p,V n,double dh,double area,double stiffness,double foot,bool top,bool commit){
        auto &old=scar[i][k];
        if(dh<=0.){if(commit)old={};return;}
        const bool pair=k==0,bed=!pair&&k<5;
        const double film=pair?.029:.006;
        const double f=stiffness*(dh<film?.5*dh*dh/film:dh-.5*film);
        const double kn=stiffness*min(dh/film,1.);
        const double friction=pair?mu:muSeat;
        // Dahl micro-slip law integrated implicitly in slip distance. The
        // bristle state is dimensionless and transported with the contact;
        // unloading weakens it continuously even if no new slip occurs.
        const V rot=old.normal.cross(n);
        const V keep=old.shear+rot.cross(old.shear);
        const V delta=change-n*n.dot(change);
        const double bound=friction*f,ell=pair?.016:.0105;
        const double dist=delta.norm();
        const V z=((keep-n*n.dot(keep))*ell+delta)/(ell+dist);
        const V t=z*bound;
        const double potential=stiffness*(dh<film?dh*dh*dh/(6.*film):.5*(dh*dh-film*dh+film*film/3.));
        const double kt=bound/(ell+dist);
        Mat tangent=I(kt)+outer(n,n).scaled(kn-kt);
        if(dist>1.e-12)tangent=tangent-(outer(z,delta)+outer(delta,z)).scaled(.372*kt/dist);
        const double slip=dist*z.norm2()+.5*ell*(z-keep).norm2();
        const V force=n*f-t;
        for(int l=0;l<count;l++){
            const auto &M=point[l];const int u=id[l];
            rhs[u]+=M.reverse(force);
            const J tx=M.times(tangent);
            for(int j=0;j<=l;j++){
                K.add(id[j],u,point[j].gram(tx));
            }
            if(top)B[u]+=M.reverse(n*kn);
        }
        if(top){ramK+=kn;press+=f;}
        if(!commit)return;
        rec.normalEnergy+=potential+.5*ell*bound*z.norm2();
        const double work=bound*slip;
        if(pair){
            rec.contacts++;rec.inner+=f;
            rec.wireSlip+=work;rec.overlap=max(dh,rec.overlap);
            squeezing[i]+=f;burnish[i]+=work;
        }else if(top){
            rec.seat++;rec.area+=area;
            rec.seatSlip+=work;
            auto a=trace+5*rec.nTrace++;a[0]=p.x;a[1]=p.z;a[2]=f;a[3]=area;a[4]=i;
        }else if(bed){
            rec.bottom+=f;
            rec.seatSlip+=work;
        }
        rub[i]+=work;
        if(rec.scratch<work){rec.scratch=work;rec.slipId=i;rec.where=p;}
        if(!old.F){
            const double speed=max(0.,-n.dot(change)/dt+(top?(depth-report[0])/dt:0.));
            rec.newTouches+=pair;
            const double hit=min(.5*speed*speed*X[i].mass*foot,potential);
            rec.clash+=hit;
            if(bed&&!top){
                landing+=hit;
                if(hit>localized){localized=hit;footID=i;footAt=p;}
            }
            if(pair){
                // A contact patch translating across a quadrature boundary
                // is still a single contact, even if the new station is dry.
                bool extended=false;
                for(int j=max(0,i-2);j<=min(i+2,N-segments);j++)
                    if(attached[j]>elapsed-.018)extended=true;
                if(!extended){
                    newborn++;birthWork+=hit;
                    if(hit>strongest){strongest=hit;lead=i;sourcePoint=p;}
                }
            }
            if(hit>rec.strong){rec.strong=hit;rec.here=p;rec.strongId=i;}
        }
        old={z,n,f};
    }
};
inline void pad(int i,bool commit){
    const auto &s=surf[i];
    auto &x=X[i];
    const bool top=s.side<0;
    const V n=ey*s.side;
    const double y=top?height-depth-x.x.y:x.x.y;
    if(s.width>0.){
        // Four-point Gauss integration across each strip of ground steel.
        for(int j=0;j<4;j++){
            const V arm=x.R.apply(s.radial*(s.width*abscissa[j])-s.upright*(s.edge*s.side));
            const double penetration=-y-n.dot(arm);
            const double area=s.arc*s.width*weights[j];
            Patch patch={};patch.surface(i,1.,arm);
            patch.add(i,1+j,x.x+arm,n,penetration,area,area*1260.,.5*weights[j],top,commit);
        }
    }else if(y<r+1.){
        V axis=x.R.apply(x.tangent.unit());
        const V arm=(axis*axis.dot(n)-n).unit()*r;
        const double penetration=-y-arm.dot(n);
        Patch patch={};patch.surface(i,1.,arm);
        patch.add(i,1,x.x+arm,n,penetration,s.arc*max(.06,2*root(max(0.,r*penetration))),9490.*s.arc,1.,top,commit);
    }else if(commit)scar[i][1]={};
    // Short coaxial mandrels fitted to both platens.
    if(y<21.+r){
        const double length=root(sq(x.x.x)+sq(x.x.z));
        const V radial=V{x.x.x,0.,x.x.z}/max(length,1.e-8);
        const double contactY=min(y,14.);
        const V v=radial*(length-35.)+n*(y-contactY);
        const V arm=-v.unit()*r;
        Patch patch={};patch.surface(i,1.,arm);
        patch.add(i,5,x.x+arm,v.unit(),r-v.norm(),1.,51745.,1.,false,commit);
    }else if(commit)scar[i][5]={};
}

// Contact quadrature follows the material on the lower turn; find the
// closest point on the *smooth* upper turn. Cubic Hermite interpolation
// with material tangents prevents chord-length chatter as contacts migrate.
struct Cubic{
    int j;
    V point,A,B,d,dd;
    double f,g;
    void at(double u){
        j=min(N-1,max(0,int(u)));
        const auto &x=X[j],&y=X[j+1];
        const double a=u-j,b=1.-a;
        const V m=x.R.apply(x.tangent),n=y.R.apply(y.tangent);
        g=a*a*(3.-2.*a);f=1.-g;
        A=m*(a*b*b);B=n*(-a*a*b);
        point=x.x*f+y.x*g+A+B;
        d=(y.x-x.x)*(6.*a*b)+m*(b*(1.-3.*a))+n*(a*(3.*a-2.));
        dd=(y.x-x.x)*(6.-12.*a)+m*(6.*a-4.)+n*(6.*a-2.);
    }
};
static double coor[MAX],distance[MAX];
inline void turns(int i,bool commit){
    const int h=i+segments;
    const auto &x=X[i];
    if((X[h].x-x.x).norm2()>sq(2.*r+6.)){
        if(commit){scar[i][0]={};distance[i]=100.;}
        return;
    }
    double t=h;
    Cubic s;
    for(int k=0;k<4;k++){
        s.at(t);
        const V v=s.point-x.x;
        const double shift=v.dot(s.d)/max(.25*s.d.norm2(),s.d.norm2()+v.dot(s.dd));
        if(mag(shift)<1.e-9)break;
        const double next=limit(t-shift,h-4.,min(double(h+4),double(N)));
        if(next==t)break;
        t=next;
    }
    const V delta=x.x-s.point;
    const double gap=delta.norm();
    if(commit){distance[i]=gap;coor[i]=t;}
    if(gap>=2.*r){if(commit)scar[i][0]={};return;}
    const V n=delta/gap;
    const double width=gap*.5;
    const V dx=n*width;
    Patch patch={};
    patch.surface(i,1.,-dx);
    patch.surface(s.j,-s.f,-s.A-dx*s.f);
    patch.surface(s.j+1,-s.g,-s.B-dx*s.g);
    const double arc=surf[i].arc*(h==N?.5:1.);
    patch.add(i,0,x.x-dx,n,2.*r-gap,arc,arc*8380.,1.,false,commit);
}
}
