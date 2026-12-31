#pragma once
#include "block.hpp"

struct Membrane {
    // Each point has a different local peel strain at failure. Narrower
    // ribs have less area and release before the cap and return flanges.
    V offset;
    double stiffness,scale,maxSlip=0,damage=0;
};
struct Bridge {
    int a,b;
    Membrane edge[6];
    bool parted=false;
    double split=0.,limit=1.;
    void resist(Body& A,Body& B,Cue& c){
        if(parted)return;
        const V normal=::normal(A.ax[0]+B.ax[0]);
        const double cohesion=tear*limit;
        bool through=true;
        double damage=0.;
        for(int j=0;j<6;j++){
            auto& at=edge[j];
            if(at.damage>=1.){damage+=1.;continue;}
            const V u=at.offset;
            const double h=u.y*.5-.083;
            const V left=A.point({8.,u.y*A.half.y,u.z*A.half.z/7.904}),right=B.point({-8.,u.y*B.half.y,u.z*B.half.z/7.904});
            V d=right-left;
            const V va=A.speed(left,h),vb=B.speed(right,h);
            V rel=vb-va;
            double dl=dot(d,normal);
            V plane=d-normal*dl;
            const double stretch=sqrt(.645*plane.mag2()+sq(max(0.,dl)));
            at.maxSlip=max(at.maxSlip,stretch);
            const double strength=cohesion*at.scale;
            const double early=.094*strength,late=.416*strength;
            const double old=at.damage;
            if(at.maxSlip>early){
                at.damage=1.-(early/at.maxSlip)*sat((late-at.maxSlip)/(late-early));
            }
            const double k=at.stiffness;
            if(at.damage>=1.){
                if(old<1.)c.sound(Crack,a,b,(left+right)*.5,normal,rel.length(),k*early*late*.5,k*early);
            }else through=false;
            damage+=at.damage;
            const double damping=.247*sqrt(k*mass);
            const double share=1.-at.damage;
            V force=((plane*.645+normal*dl)*k+rel*damping)*share;
            A.add(force,left,h);B.add(-force,right,h);
        }
        split=damage/6.;
        if(through)parted=true;
    }
};

struct Socket {
    double x,z,u,v;
    int stud;
    bool live=true;
    double wear=0.;
};

struct Seat {
    // Resolve the shear history rather than an instantaneous drag force.
    // Transport the sticking spring in the changing normal plane.
    V slide;
    double spin=0.;
    Record sound;
    void clear(){slide=V{};spin=0.;}
    V friction(V axis,V velocity,double cap,double k,double damp){
        if(cap<=0.){slide={};return {};}
        slide+=velocity*dt;
        slide-=axis*dot(axis,slide);
        V target=slide*k+velocity*damp;
        double length=target.mag2();
        if(length>cap*cap){
            V f=target*(cap/sqrt(length));
            slide=(f-velocity*min(damp,.54*cap/sqrt(velocity.mag2()+1.e-15)))*(1./k);
            return f;
        }
        return target;
    }
    V twist(V axis,V omega,double radius,double load,double k,double damp){
        double rate=dot(omega,axis);
        spin+=rate*dt;
        double limit=radius*.465*load;
        double stiffness=k*sq(radius)*.421;
        double trial=stiffness*spin+rate*damp*sq(radius)*.32;
        double moment=clamp(trial,-limit,limit);
        if(abs(moment)<abs(trial))spin=moment/stiffness;
        V roll=omega-axis*rate;
        double strength=min(radius*load*.032,roll.length()*damp*sq(radius)*.239);
        return axis*moment+normal(roll)*strength;
    }
};
struct Pair {
    int a,b,bridge=-1;
    // A paired lug can only connect a lower face to a specific upper
    // socket. It may release in tension or tear through in shear.
    Socket locks[4];
    int count=0;
    bool free=true;
    int captive=0;
    Seat skin;
    double impact=0.;
    int old=0;
    void withdraw(const Body& low,const Body& high){
        if(!captive)return;
        // A tilted stud can leave the centre of a receptacle while its
        // far rim is still inside. Never convert that overlap to spring
        // energy by switching contacts at the centre crossing.
        V axis=high.ax.local(low.ax[1]);
        double radius=.5*(peg-low.pin.d);
        V span=high.half;
        for(int k=0;k<3;k++){
            span[k]+=radius+.079+(2.331-radius)*sqrt(max(0.,1.-sq(axis[k])));
        }
        for(int j=0;j<4;j++)if(captive&(1<<j)){
            V p=low.stud(j)-low.ax[1]*radius;
            V q=absvec(high.ax.local(p-high.x))-span;
            if(max(q.x,max(q.y,q.z))>0.)captive^=1<<j;
        }
    }
    void bind(Body& low,Body& high){
        count=0;
        for(int i=0;i<4;i++){
            double x=(i&1?4.:-4.),z=(i&2?4.:-4.);
            V p=low.point({x,H*.5,z});
            V q=high.ax.local(p-high.x);
            if(abs(q.x)<7.8&&abs(q.z)<7.8){
                auto round=[](double v){return v<0.?-4.:4.;};
                locks[count++]={x,z,round(q.x),round(q.z),i};
                captive|=1<<i;
                free=false;
            }
        }
    }
    void interlock(Body& low,Body& high,Cue& c){
        const V n=normal(low.ax[1]+high.ax[1]);
        bool active=false;
        const double shear=865.*grip;
        for(int i=0;i<count;i++){
            auto& p=locks[i];
            const V bottom=low.point({p.x,low.half.y,p.z});
            const V top=high.point({p.u,-high.half.y,p.v});
            V r=top-bottom;
            const double gap=dot(r,n);
            const V v=high.speed(top,-.583)-low.speed(bottom,.417);
            const double speed=dot(v,n);
            V side=r-n*gap;
            V travel=v-n*speed;
            // Hold in tension up to withdrawal. The transverse capacity
            // decreases during root yielding and as the stud comes out.
            double engagement=sat(1.-(gap+low.pin.d)/peg);
            const double loss=ease((max(low.wall.p,high.wall.p)-.21)/1.54);
            if(p.live){
                p.wear=max(p.wear,max(side.length()/.466,.717*loss));
                if(gap+low.pin.d>peg-.024||p.wear>1.||low.wall.p>2.78||high.wall.p>2.21){
                    p.live=false;
                    c.sound(Unlock,a,b,(top+bottom)*.5,n,v.length(),
                        .5*min(shear*side.mag2(),41.)+2.42*grip,shear*side.length());
                }else active=true;
            }
            const double lock=p.live?engagement*(1.-.752*loss)*(1.-.472*p.wear):0.;
            double pull=gap>0.?min(gap*415.,grip*4.7*lock):0.;
            V tangent=side*shear+travel*(.243*sqrt(shear*mass));
            double limit=128.*grip*lock;
            if(tangent.mag2()>sq(limit))tangent=normal(tangent)*limit;
            V f=n*(-pull)-tangent;
            low.add(-f,bottom,.417);high.add(f,top,-.583);
        }
        if(!active)free=true;
    }
};
