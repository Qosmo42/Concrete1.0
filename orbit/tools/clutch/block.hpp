// Interlocking ABS half-shells. Millimetres, grams, milliseconds and N.
// Each moulding has two spatial frames with independent wall and pin
// crushing modes. A cohesive section links their inner edges. No directly
// animated block transforms or impulses are used during the solve.
#pragma once
#include <array>
#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdlib>
#include <cstdio>
#include <cstring>
#include <vector>
#include <random>
#include <string>
#include <chrono>
#include <utility>
#include <limits>
using std::vector;
using std::min;
using std::max;
using std::abs;
using std::sqrt;
using std::clamp;

inline double setting(const char* name,double x){
    auto p=std::getenv(name);return p?std::atof(p):x;
}
constexpr double pi=3.141592653589793;
constexpr double H=9.6,peg=1.73,g=.00981,unitMass=1.17658;
inline double sat(double x){return clamp(x,0.,1.);}
inline double ease(double x){x=sat(x);return x*x*(3.-2.*x);}
inline double lerp(double a,double b,double q){return a+(b-a)*q;}
inline double sq(double a){return a*a;}
struct V {
    double x=0,y=0,z=0;
    double& operator[](int j){return (&x)[j];}
    double operator[](int j)const{return (&x)[j];}
    V operator-()const{return {-x,-y,-z};}
    V operator+(V b)const{return {x+b.x,y+b.y,z+b.z};}
    V operator-(V b)const{return {x-b.x,y-b.y,z-b.z};}
    V operator*(double a)const{return {x*a,y*a,z*a};}
    V& operator+=(V b){*this=*this+b;return *this;}
    V& operator-=(V b){*this=*this-b;return *this;}
    double mag2()const{return x*x+y*y+z*z;}
    double length()const{return sqrt(mag2());}
};
V cwise(V a,V b){return {a.x*b.x,a.y*b.y,a.z*b.z};}
double dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}
V cross(V a,V b){return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}
V normal(V a){return a*(1./sqrt(a.mag2()+1.e-28));}
V absvec(V a){return {abs(a.x),abs(a.y),abs(a.z)};}
struct Q {
    V r;double s=1;
    Q operator*(Q b)const{return {cross(r,b.r)+r*b.s+b.r*s,s*b.s-dot(r,b.r)};}
    void move(V w,double dt){
        double f=.5*dt;
        V dr=(w*s+cross(w,r))*f;
        s-=f*dot(w,r);r+=dr;
        double c=1./sqrt(r.mag2()+s*s);
        r=r*c;s*=c;
    }
};
struct Axes{
    V e[3];
    Axes()=default;
    Axes(const Q& q){
        double x=q.r.x,y=q.r.y,z=q.r.z,w=q.s;
        e[0]={1.-2.*(y*y+z*z),2.*(x*y+w*z),2.*(x*z-w*y)};
        e[1]={2.*(x*y-w*z),1.-2.*(x*x+z*z),2.*(y*z+w*x)};
        e[2]={2.*(x*z+w*y),2.*(y*z-w*x),1.-2.*(x*x+y*y)};
    }
    V operator[](int j)const{return e[j];}
    V world(V v)const{return e[0]*v.x+e[1]*v.y+e[2]*v.z;}
    V local(V v)const{return {dot(e[0],v),dot(e[1],v),dot(e[2],v)};}
};
const double taperSlope=setting("TAPER",0.),tipRadius=setting("TIP",12.73);
const double compliance=setting("SOFTNESS",1.);
const double grip=setting("GRIP",1.);
const double tear=setting("TEAR",1.);
const double strength=setting("STRENGTH",1.);
const double studYield=setting("PIN",1.);
const double tolerance=setting("SPLAY",1.);
const double traction=setting("FRICTION",1.);
const double bounce=setting("BOUNCE",1.);
// Local energy loss from a folding rib. Compression loads the elastically
// supported face. During rapid separation it cannot return that load in
// full. The rate is a normal relative velocity in mm/ms, not body speed.
const double hysteresis=setting("HYST",0.);
inline double recover(double closing){
    if(hysteresis==0.||closing>=0.)return 1.;
    const double x=closing*hysteresis;
    return .066+.934/(1.+x*x);
}
const double kFace=setting("FACE",33400.);
const double bodyDrag=setting("DRAG",.0029);
const double twistDrag=setting("TWIST",.0045);
const double quadratic=setting("AIR",0.);
const double bias=setting("BIAS",1.);
const double tangentRatio=setting("RATIO",.317);
const double rate=setting("RATE",1.);
const double inertial=setting("INERTIA",1.);
const bool coupling=setting("SPIN",1.);
const double traceFrom=setting("WATCH",1.e19);
int printed=0;
const double couplePin=setting("ROOF",.217);
const double sideResponse=setting("SIDES",1.);
double dt,mass,elasticTime;
int sub,nFrames,hz;
struct Crush {
    double d=0,p=0,v=0,F=0,work=0;
    double cap(double at,double Y,bool stud)const{
        if(stud){
            // Fold the protruding hollow-rooted studs into the roof first.
            double h=.86+.14*sq(sat(1.-at/.47))+.111*at+2.63*sq(sat((at-1.07)/.442));
            return Y*studYield*h;
        }
        // A local maximum, shell buckling with stress softening, and
        // subsequent densification when the folded webs bear on the cap.
        double h=.312+.688*sq(sat(1.-at/1.536))+.065*at
                    +.391*sq(std::max(0.,at-3.29))+.817*sq(std::max(0.,at-4.47));
        return Y*strength*h;
    }
    void advance(double k,double Y,bool stud){
        double bound=stud?1.696:5.44;
        // Damped semi-implicit update. The velocity participates in
        // contact damping, so do not derive it from an overdamped pulse.
        double f=F-k*(d-p);
        double inertia=mass*(stud?.584:.376);
        v=(v+dt*f/inertia)/(1.+elasticTime*dt*sqrt(k/inertia));
        double next=clamp(d+dt*v,max(0.,p-.025),bound);
        double yield=cap(p,Y,stud);
        if(k*(next-p)>yield){
            double step=next-p-yield/k;
            p+=step;work+=step*yield;
        }
        v=(next-d)/dt;d=next;F=0.;
    }
};
struct Body{
    int id,which,row,label,hand;
    double modulus,factor,sign,weak;
    Q q;
    Axes ax;
    V x,v,w,force,torque;
    V lastPos,half,bounds,prior,ref;
    V inertia,inv;
    Crush wall,pin;
    bool awake=true;
    double fade=0.;
    void reset(){
        force={0.,-g*mass,0.};torque={};
        ax=Axes(q);
        double d=wall.d;
        double side=tolerance*(.17*d+.14*sat(d/.63));
        half={7.939,(H-d)*.5,7.904+side};
        bounds=absvec(ax[0])*half.x+absvec(ax[1])*(half.y+peg-pin.d)+absvec(ax[2])*half.z;
        // The heavier top accounts for 4 studs and the roof. Its centre
        // moves slightly down as the lugs collapse.
        ref=ax[1]*(.847-.217*pin.d-.083*d);
        inertia=V{34.37-1.996*d,46.23,34.51-1.924*d}*mass;
        inv={1./inertia.x,1./inertia.y,1./inertia.z};
    }
    V point(V u)const{return x+ax.world(u);}
    double radial(V p)const{
        return clamp(dot(p-x,ax[2])/half.z,-1.,1.)*sideResponse*tolerance*(.17+(wall.d<.63?.14/.63:0.));
    }
    V speed(V p,double h=0.,double cap=-couplePin)const{
        return v+cross(w,p-x-ref)-ax[1]*(h*wall.v+cap*pin.v)+ax[2]*(radial(p)*wall.v);
    }
    // h = fraction of shortening measured from the half-shell centroid.
    void add(V f,V p,double h,double cap=-couplePin){
        force+=f;
        torque+=cross(p-x-ref,f);
        double fy=dot(f,ax[1]);
        wall.F+=dot(f,ax[2])*radial(p)-h*fy;
        pin.F-=cap*fy;
    }
    double arm(V p)const{
        return clamp(dot(p-x,ax[1])/(2.*half.y),-.5,.5)-.083;
    }
    double weight(V r,V n)const{
        V c=ax.local(cross(r-ref,n));
        return 1./mass+dot(c,cwise(c,inv));
    }
    V stud(int i)const{return point({(i&1)?4.:-4.,half.y+peg-pin.d,(i&2)?4.:-4.});}
    double advance(){
        if(!awake)return 0.;
        const V C=x+ref;
        V local=ax.local(w);
        V moment=ax.local(torque);
        if(coupling)moment-=cross(local,cwise(inertia,local));
        v+=force*(dt/mass);
        v=v*(1.-dt*(bodyDrag+quadratic*v.length()));
        w=(w+ax.world(cwise(moment,inv))*dt)*(1.-dt*(twistDrag+quadratic*8.*w.length()));
        q.move(w,dt);
        const double old=wall.work+pin.work;
        wall.advance(13560.*modulus,3380.*factor,false);
        pin.advance(9270.*modulus,1580.*factor,true);
        x=C+v*dt-Axes(q)[1]*(.847-.217*pin.d-.083*wall.d);
        return wall.work+pin.work-old;
    }
};
enum Type{Block=0,Bed=1,Die=2,Lug=3,Unlock=4,Crack=5,Collapse=6,Mould=7};
struct Arrival {
    double time;
    int type,a,b;
    V p,n;
    double speed,work,peak;
};
struct Record{
    double time=0,pre=0,force=0;
    V p,n;
    int type=0;
    double last=-2.;
    int index=-1;
};
struct Cue{
    vector<Arrival> sounds;
    double t;
    void sound(int kind,int a,int b,V p,V n,double v,double E,double F){
        sounds.push_back({t,kind,a,b,p,n,v,E,F});
    }
    void hit(Record& c,int kind,const Body& a,int b,V p,V n,double dv,double force,double effective){
        // First closing speed starts the event. Incipient contact and any
        // growth of the normal force are recorded at the substep clock.
        if(force<.001)return;
        double lapse=t-c.last;c.last=t;
        if(t>traceFrom&&force>97.&&printed<96&&(lapse>.00001+dt||force>440.)){
            std::printf("Pulse %.7f %d %d %d p %.4f %.4f %.4f n %.4f %.4f %.4f dv %.3f N %.3f lag %.5g\n",
                t,kind,a.id,b,p.x,p.y,p.z,n.x,n.y,n.z,dv,force,lapse);
            printed++;
        }
        if(c.index>=0&&t-c.time<.46){
            auto& last=sounds[c.index];
            last.peak=max(last.peak,force);
        }
        if(dv<.029||t<c.time+.65||lapse<.093)return;
        c={t,dv,force,p,n,kind,t,int(sounds.size())};
        double E=.5*dv*dv*effective*unitMass/mass;
        sound(kind,a.id,b,p,n,dv,E,force);
    }
};
