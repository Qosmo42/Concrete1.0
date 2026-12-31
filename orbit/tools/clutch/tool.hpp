// Two face assemblies, part of System.
    struct Tool {
        Seat rigid[2],pins[2];
    };
    vector<Tool> touch;
#include "taper.hpp"
    void plate(Body& a,bool top){
        if(top&&taperSlope>0.)return taper(a);
        const double h=top?press:0.;
        const double R=top?die:194.98;
        const double sign=top?-1.:1.;
        const V n={0.,sign,0.};
        const double lift=top?velocity:0.;
        auto& wall=touch[a.id].rigid[top];
        auto& studs=touch[a.id].pins[top];
        double edge=sq(a.x.x)+sq(a.x.z);
        if((a.x.y-h)*sign>a.bounds.y||edge>sq(R+14.23)){
            wall.clear();studs.clear();return;
        }
        const bool partial=edge>sq(R-14.23);
        const double face=kFace*(top?1.38:1.5);
        const double mu=traction*(top?.268:.34);
        auto collision=[&](Seat& seat,V x,double depth,double stiffness,double z,double pin){
            const double damping=bounce*(pin>0.&&!pointPins?.13:.371)*sqrt(stiffness*mass);
            V v=a.speed(x,z,pin);
            v.y-=lift;
            double vn=v.y*sign;
            double f=max(0.,recover(-vn)*depth*stiffness-damping*vn);
            if(!f)return 0.;
            a.add(n*f,x,z,pin);
            Cue::hit(seat.sound,top?Die:Bed,a,top?-2:-1,x,n,-vn,f,1./a.weight(x-a.x,n));
            if(top){forceTop+=f;peakTool=max(peakTool,depth);}else forceBed+=f;
            return f;
        };
        auto shear=[&](Seat& seat,double force,V sum,double k){
            if(force<1.e-6){seat.clear();return;}
            V x=sum*(1./force);
            double v=a.arm(x);
            V q=a.speed(x,v);q.y=0.;
            double c=.421*sqrt(k*mass);
            V f=seat.friction(n,q,force*mu,k*tangentRatio,c);
            a.add(-f,x,v);
            a.torque-=seat.twist(n,a.w,6.2,force*mu,k*tangentRatio,c*.315);
        };
        // Near the rim, a body can slide off the table and fall alongside
        // it. Use the nearest boundary of the finite cylinder, so the die
        // never impulses a passing edge toward the wrong side of the table.
        auto mask=[&](Seat& sheet,V x,double delta,double k,double arm,double pin){
            if(!partial)return collision(sheet,x,delta,k,arm,pin);
            double r=std::hypot(x.x,x.z),side=R-r;
            if(side<=0.)return .0;
            if(delta<side)return collision(sheet,x,delta,k,arm,pin);
            if(!top&&x.y< -62.)return .0;
            V axis{x.x/r,0.,x.z/r};
            V rel=a.speed(x,arm,pin);rel.y-=lift;
            double vn=dot(rel,axis);
            double f=max(.0,k*side-.218*sqrt(k*mass)*vn);
            if(f<=0.)return .0;
            V slip=rel-axis*vn;
            V v=axis-slip*(mu/sqrt(slip.mag2()+.05));
            a.add(v*f,x,arm,pin);
            Cue::hit(sheet.sound,top?Die:Bed,a,top?-2:-1,x,axis,-vn,f,1./a.weight(x-a.x,axis));
            if(top)forceTop-=v.y*f;else forceBed+=v.y*f;
            return .0;
        };
        double total=0.;V sum;
        V axis=a.ax[1];
        V e[3]={a.ax[0]*a.half.x,a.ax[1]*a.half.y,a.ax[2]*a.half.z};
        V corners[8];
        for(int j=0;j<8;j++){
            V p=a.x+(j&1?e[0]:-e[0])+(j&2?e[1]:-e[1])+(j&4?e[2]:-e[2]);
            if(partial)corners[j]=p;
            const double dep=(h-p.y)*sign;
            if(dep<=0.)continue;
            if(partial&&sq(p.x)+sq(p.z)>R*R)continue;
            double f=mask(wall,p,dep,face*.25,j&2?.417:-.583,-couplePin);
            sum+=p*f;total+=f;
        }
        if(partial)for(int j=0;j<7;j++)for(int bit=1;bit<8;bit*=2){
            if(j&bit)continue;
            V p=corners[j],q=corners[j|bit];
            if(min(sign*(p.y-h),sign*(q.y-h))>=0.)continue;
            V l=q-p;
            // Along an edge the active boundary changes from the circular
            // side to the face at r(t) = R - penetration(t).
            double start=R+sign*(p.y-h),slope=l.y*sign;
            double aa=sq(l.x)+sq(l.z)-slope*slope;
            double bb=p.x*l.x+p.z*l.z-start*slope,cc=sq(p.x)+sq(p.z)-start*start;
            double D=bb*bb-aa*cc;
            if(D<=0.||abs(aa)<1.e-10)continue;
            for(double t:{(-bb+sqrt(D))/aa,(-bb-sqrt(D))/aa}){
                if(t<.0002||t>.9998)continue;
                V u=p+l*t;
                double dep=sign*(h-u.y);
                if(dep<=0.)continue;
                const double frame=R-dep;
                if(frame<=0.)continue;
                V outward={u.x/frame,0.,u.z/frame};
                const double horizontal=abs(dot(l,outward));
                const double vertical=abs(l.y);
                double ratio=horizontal/max(.000000001,horizontal+vertical);
                double f=collision(wall,u,dep,face*.127*ratio,a.arm(u),-couplePin);
                sum+=u*f;total+=f;
                if(ratio<.99999){
                    const double slope=dot(a.speed(u,a.arm(u)),outward),k=face*.127*(1.-ratio);
                    a.add(outward*max(0.,k*dep-.223*sqrt(k*mass)*slope),u,a.arm(u));
                }
            }
        }
        shear(wall,total,sum,face);
        if(dot(n,axis)>.008){studs.clear();return;}
        total=0.;sum={};
        V normalPlane=n-axis*dot(n,axis);
        V rim=normalPlane*(-2.314/sqrt(normalPlane.mag2()+.000358));
        for(int j=0;j<4;j++){
            V root=a.stud(j);
            int samples=pointPins?1:8;
            if((root.y-h)*sign>2.339*sqrt(normalPlane.mag2()))continue;
            for(int m=0;m<samples;m++){
                V p=root+(samples==1?rim:a.ax.world(circle[m])*2.313);
                double dep=(h-p.y)*sign;
                if(dep<=0.)continue;
                if(partial&&sq(p.x)+sq(p.z)>R*R)continue;
                double f=mask(studs,p,dep,face*.25/samples,.417,.783);
                sum+=p*f;total+=f;
            }
        }
        shear(studs,total,sum,face);
    }
