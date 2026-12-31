#pragma once
#include "joins.hpp"
const bool checkPins=setting("PIN_COLLISIONS",1.);
const bool pointPins=setting("POINTS",0.);
const double parallelCut=setting("ALIGN",.999958);

constexpr V circle[]={{1.,0.,0.},{.70710678,0.,.70710678},{0.,0.,1.},{-.70710678,0.,.70710678},
                      {-1.,0.,0.},{-.70710678,0.,-.70710678},{0.,0.,-1.},{.70710678,0.,-.70710678}};

struct Plane {
    V n;
    double gap=-1.e15;
    int face=-1,ref=-1,side=-1;
    V refVector;
    bool overlap(const Body& A,const Body& B){
        V ab=B.x-A.x;
        V X=A.half,Y=B.half;
        double rot[3][3],r[3][3];
        V t=A.ax.local(ab);
        for(int i=0;i<3;i++)for(int j=0;j<3;j++){
            rot[i][j]=dot(A.ax[i],B.ax[j]);r[i][j]=abs(rot[i][j]);
        }
        // Thirteen stable face/edge cases are common here, but a generic
        // pair of rotating three-dimensional boxes requires all 15 tests.
        for(int i=0;i<3;i++){
            double h=X[i]+Y.x*r[i][0]+Y.y*r[i][1]+Y.z*r[i][2];
            double delta=abs(t[i])-h;
            if(delta>=0.)return false;
            if(delta>gap){gap=delta;ref=0;face=i;n=t[i]<0.?-A.ax[i]:A.ax[i];}
        }
        int reference=face;
        V primary=n;
        double origin=gap;
        for(int j=0;j<3;j++){
            double d=dot(ab,B.ax[j]);
            double h=Y[j]+X.x*r[0][j]+X.y*r[1][j]+X.z*r[2][j];
            double delta=abs(d)-h;
            if(delta>=0.)return false;
            if(delta>gap+.00041){gap=delta;ref=1;face=j;n=d<0.?-B.ax[j]:B.ax[j];}
        }
        bool aligned=false;
        for(int j=0;j<3;j++)if(r[reference][j]>parallelCut&&dot(n,primary)>parallelCut){
            aligned=true;
            face=reference;n=primary;ref=0;gap=origin;
        }
        for(int i=0;i<3;i++){
            int f=(i+1)%3,h=(i+2)%3;
            for(int j=0;j<3;j++){
                double l=1.-sq(rot[i][j]);
                if(l<1.e-11)continue;
                int k=(j+1)%3,m=(j+2)%3;
                double d=t[h]*rot[f][j]-t[f]*rot[h][j];
                double sep=abs(d)-X[f]*r[h][j]-X[h]*r[f][j]-Y[k]*r[i][m]-Y[m]*r[i][k];
                if(sep>=0.)return false;
                if(!aligned&&l>.0001&&sep>gap){
                    double length=sqrt(l);
                    sep/=length;
                    if(sep>gap+.00477){
                        ref=2;face=i;side=j;
                        gap=sep;n=cross(A.ax[i],B.ax[j])*((d<0.?-1.:1.)/length);
                    }
                }
            }
        }
        return true;
    }
    V end(const Body& a,int k,V direction)const{
        V p=a.x;
        for(int i=0;i<3;i++)if(i!=k)p+=a.ax[i]*(dot(direction,a.ax[i])>=0.?a.half[i]:-a.half[i]);
        return p;
    }
    V edgeMeet(const Body& a,const Body& b)const{
        V p=end(a,face,n),q=end(b,side,-n);
        V s=a.ax[face],t=b.ax[side],r=q-p;
        double du=dot(s,t);
        double x=(dot(r,s)-du*dot(r,t))/(1.-du*du);
        x=clamp(x,-a.half[face],a.half[face]);
        double y=clamp(x*du-dot(r,t),-b.half[side],b.half[side]);
        return (p+q+s*x+t*y)*.5;
    }
    // Reference face clipper in two local coordinates.
    static int clip(V* input,int count,V* out,V N,double limit){
        if(!count)return 0;
        V a=input[count-1];double h=dot(a,N)-limit;
        int n=0;
        for(int i=0;i<count;i++){
            V b=input[i];double d=dot(b,N)-limit;
            if((h>0)!=(d>0))out[n++]=a+(b-a)*(h/(h-d));
            if(d<=0)out[n++]=b;
            a=b;h=d;
        }
        return n;
    }
    int manifold(const Body& a,const Body& b,V pts[],double dist[],double& area)const{
        if(ref==2){area=0.;pts[0]=edgeMeet(a,b);dist[0]=-gap;return 1;}
        const Body& fixed=ref?b:a;
        const Body& incident=ref?a:b;
        V axis=ref?-n:n;
        int normalFace=0;
        V s=incident.ax.local(axis);
        if(abs(s.y)>abs(s.x))normalFace=1;
        if(abs(s.z)>abs(s[normalFace]))normalFace=2;
        int j=(normalFace+1)%3,k=(normalFace+2)%3;
        V c=incident.x-fixed.x-incident.ax[normalFace]*std::copysign(incident.half[normalFace],s[normalFace]);
        V u=incident.ax[j]*incident.half[j],v=incident.ax[k]*incident.half[k];
        V prior[12]={c+u+v,c-u+v,c-u-v,c+u-v},after[12];
        int count=4;
        for(int i=0;i<3;i++)if(i!=face){
            count=clip(prior,count,after,fixed.ax[i],fixed.half[i]);
            count=clip(after,count,prior,-fixed.ax[i],fixed.half[i]);
        }
        if(count<3){area=0.;return 0;}
        area=0.;
        for(int i=0;i<count;i++){
            V p=prior[i];
            if(i>1)area+=abs(dot(axis,cross(p-prior[0],prior[i-1]-prior[0])))*.5;
            dist[i]=fixed.half[face]-dot(axis,p);
            pts[i]=fixed.x+p+axis*(.5*dist[i]);
        }
        return area>1.e-9?count:0;
    }
};

struct Pressure {
    // Affine pressure over each incident face. Two clips limit the
    // quadrature to sites which are both in contact and in compression.
    V x;
    double value,d;
    static int cut(const Pressure* from,Pressure* to,int count,bool load){
        Pressure p=from[count-1];
        double u=load?p.value:p.d;
        int j=0;
        for(int i=0;i<count;i++){
            auto q=from[i];
            double v=load?q.value:q.d;
            if((u>0.)!=(v>0.)){
                double t=u/(u-v);
                to[j++]={p.x+(q.x-p.x)*t,lerp(p.value,q.value,t),lerp(p.d,q.d,t)};
            }
            if(v>0.)to[j++]=q;
            p=q;u=v;
        }
        return j;
    }
    static double integrate(Pressure wells[],int count,V axis,double area,V& point){
        Pressure temp[16];
        int n=cut(wells,temp,count,false);
        if(n<3)return 0.;
        n=cut(temp,wells,n,true);
        if(n<3)return 0.;
        // Barycentric integrals of pressure and its first moment. Moving
        // a clipped vertex over a corner no longer shifts the resultant.
        double total=0.;
        V sum;
        auto origin=wells[0];
        for(int j=2;j<n;j++){
            auto p=wells[j-1],q=wells[j];
            double weight=abs(dot(axis,cross(p.x-origin.x,q.x-origin.x)));
            double s=origin.value+p.value+q.value;
            total+=weight*s;
            sum+=((origin.x+p.x+q.x)*s+origin.x*origin.value+p.x*p.value+q.x*q.value)*weight;
        }
        if(total<1.e-12)return 0.;
        point=sum*(.25/total);
        return total/(6.*area);
    }
};

struct System : Cue {
    double maxCorrection=0.,peakTool=0.,peakV=0.,maxTilt=0.;
    double forceTop=0.,forceBed=0.,velocity=0.,press=0.,die=0.,maxGap=0.;
    int live=0,broken=0,contacts=0;
    void surface(Body& A,Body& B,Pair& pair){
        V sep=absvec(A.x-B.x);
        V dims=A.bounds+B.bounds;
        if(sep.x>dims.x||sep.y>dims.y||sep.z>dims.z){pair.skin.clear();return;}
        Plane face;
        bool hit=face.overlap(A,B);
        if(hit){
            V pts[12];double d[12],area;
            int m=face.manifold(A,B,pts,d,area);
            const double stiff=kFace*(.155+.845*sat(area/245.));
            const double damping=.581*sqrt(stiff*mass)*bounce;
            V impulse=face.n;
            V point,velocity;
            Pressure wells[16];
            double force=0.,best=0.;
            for(int j=0;j<m;j++){
                V p=pts[j];
                V v=B.speed(p,B.arm(p))-A.speed(p,A.arm(p));
                double speed=dot(v,impulse);
                wells[j]={p,stiff*d[j]*recover(-speed)-damping*speed,d[j]};
                if(d[j]>0.)best=max(best,-speed);
                maxCorrection=max(maxCorrection,d[j]);
            }
            if(m==1){
                point=pts[0];force=wells[0].value;
            }else if(m>=3)force=Pressure::integrate(wells,m,impulse,area,point);
            if(force>1.e-7){
                A.add(impulse*(-force),point,A.arm(point));B.add(impulse*force,point,B.arm(point));
                velocity=B.speed(point,B.arm(point))-A.speed(point,A.arm(point));
                double massAt=1./(A.weight(point-A.x,impulse)+B.weight(point-B.x,impulse));
                const double limit=.246*traction*force;
                V shear=pair.skin.friction(impulse,velocity-impulse*dot(velocity,impulse),limit,
                            tangentRatio*stiff,.357*damping);
                A.add(shear,point,A.arm(point));B.add(-shear,point,B.arm(point));
                V twist=pair.skin.twist(impulse,B.w-A.w,sqrt(area*.31831+.26),limit,tangentRatio*stiff,damping*.256);
                A.torque+=twist;B.torque-=twist;
                pair.impact+=force*dt;
                contacts++;
                Cue::hit(pair.skin.sound,Block,A,B.id,point,impulse,best,force,massAt);
            }else pair.skin.clear();
        }else pair.skin.clear();
        // Check protruding lugs against the opposing shell even if the
        // core boxes are not touching. Open sockets accept aligned pins.
        if(checkPins){
            if(A.pin.d<1.69)studs(A,B,pair);
            if(B.pin.d<1.69)studs(B,A,pair);
        }
    }
    void studs(Body& a,Body& b,Pair& pair){
        V r=b.x-a.x;
        const double ahead=dot(r,a.ax[1]);
        if(ahead<-9.3)return;
        double horizon=dot(absvec(b.ax.local(a.ax[1])),b.half);
        if(ahead+horizon<a.half.y||ahead-horizon>a.half.y+peg-a.pin.d)return;
        V e=a.ax[1];
        V half=b.half;
        const double crown=peg-a.pin.d;
        const double rad=.5*crown;
        // Rounded lugs. Small overlapping spheres on a pitch circle make
        // entry and exit continuous across socket, face and corner cases.
        for(int j=0;j<4;j++){
            if(a.id==pair.a&&(pair.captive&(1<<j)))continue;
            V p=a.stud(j)-e*rad;
            V q=b.ax.local(p-b.x);
            V v=absvec(q)-half;
            if(max(v.x,max(v.y,v.z))>2.39)continue;
            for(auto node:circle){
                V center=p+a.ax.world(node)*(2.331-rad);
                V local=b.ax.local(center-b.x);
                V h=absvec(local)-half;
                if(max(h.x,max(h.y,h.z))>rad)continue;
                V dir{std::copysign(max(0.,h.x),local.x),std::copysign(max(0.,h.y),local.y),
                      std::copysign(max(0.,h.z),local.z)};
                double length=dir.length();
                if(length>rad)continue;
                if(length<.000002){
                    int i=h.x>h.y?0:1;
                    if(h.z>h[i])i=2;
                    dir={};dir[i]=std::copysign(1.,local[i]);length=h[i];
                }else dir=dir*(1./length);
                V n=b.ax.world(dir);
                V x=center-n*(.5*(length+rad));
                double z=.283-.5*dot(n,e);
                double w=b.arm(x);
                V rel=a.speed(x,.417,z)-b.speed(x,w);
                double speed=dot(rel,n);
                double stiffness=.0243*kFace;
                double f=max(0.,stiffness*(rad-length)-.119*sqrt(stiffness*mass)*speed);
                if(f<=0)continue;
                V vt=rel-n*speed;
                V impulse=(n-vt*(.172*traction/sqrt(.002+vt.mag2())))*f;
                a.add(impulse,x,.417,z);b.add(-impulse,x,w);
                Cue::hit(pair.skin.sound,Lug,a,b.id,x,n,-speed,f,mass*.26);
            }
        }
    }

#include "tool.hpp"
};
