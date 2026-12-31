#include "copper-tool.h"
namespace rolling{
static double choices[64];
static void setup(){
    auto a=choices;
    A=int(a[0]);S=int(a[1]);samples=int(a[2]);axialSub=a[32]?int(a[32]):samples;length=a[3];height=a[4];wall=a[5];
    width=a[6];stop=a[7];span=a[8];rollRadius=a[9];stopper=a[10];
    copper={};copper.E=a[11];copper.v=a[12];copper.Y=a[13];copper.K=a[14];copper.n=a[15];copper.B=a[16];
    copper.init();
    materialDensity=a[17];frictionBed=a[18];frictionTool=a[19];Kpad=a[20];
    eccentricity=a[21];phase=a[22];inertialFactor=a[23];
    drag=a[24];J=a[25];spinDamping=a[26];skidN=a[27];
    plate=a[28]>.5;gravity=a[29];softening=a[30];bias=a[31];
    initialize();pressureLimit=1.e9;oldHorizontal=vGap=0.;
    for(int i=0;i<N;i++)p[i].gauge=wall;
    stats[31]=toolX;stats[35]=height;stats[36]=width;
    stats[37]=-.5*length;stats[38]=.5*length;stats[58]=mass*1.e6;stats[59]=totalVolume;
}
static void write(){
    for(int i=0;i<N;i++){
        auto w=pose+i*8;
        auto &v=p[i];
        w[0]=v.x.x;w[1]=v.x.y;w[2]=v.x.z;
        w[3]=v.gauge;w[4]=v.yield;w[5]=v.wear;w[6]=v.wearBed;w[7]=v.stress;
    }
}
}
API void *data(int i){using namespace rolling;return i==1?(void*)stats:i==2?(void*)pose:i==3?(void*)trace:i==4?(void*)report:(void*)choices;}
API void init(){rolling::setup();}
API void cap(double p){rolling::pressureLimit=p;}
API double depth(){return rolling::height-rolling::gap;}
API void snapshot(){rolling::write();}
API int step(double h,double d,double x,double k,int n,int accept){
    return rolling::integrate(h,d,x,k,n,accept);
}

namespace rolling{
static void verify(){
    for(auto &x:report)x=0.;
    // First check rigid-body invariance and the shell gradient.
    double e=0.,m=0.,b=0.;
    for(int i=0;i<N;i++){
        auto &a=p[i];const V v=a.x0;
        a.du=V{.6*v.x-.8*v.y+5.,.8*v.x+.6*v.y-16.,v.z}-v;
    }
    for(int j=0;j<nQ;j++){
        auto &a=quadrature[j];
        Section q;q.prepare(a);
        e=max(e,max(q.e.norm(),(q.k-ey*a.curvature).norm()));
    }
    for(int i=0;i<N;i++){
        auto &a=p[i];const V v=a.x0;
        a.du={.023*v.x+sq(v.y)*.0003,.011*v.x-.1*v.y+sq(v.z)*.0009,.04*v.z-.0007*v.x*v.z};
    }
    for(int j=0;j<nQ;j+=23){
        auto &a=quadrature[j];Section q;q.prepare(a);
        for(int i=0;i<27;i++){
            int u=q.id[i];
            double &value=p[u/3].du[u%3];
            Section l,r;
            value-=.00001;l.prepare(a);value+=.00002;r.prepare(a);value-=.00001;
            V v={},w={};
            for(int h=0;h<27;h++)if(u==q.id[h]){v+=q.m[h];w+=q.b[h];}
            m=max(m,((r.e-l.e)*50000.-v).norm());b=max(b,((r.k-l.k)*50000.-w).norm());
        }
    }
    report[0]=e;report[1]=m;report[2]=b;
    for(int i=0;i<N;i++)p[i].du={};
    State previous={};
    double y=0.,ut=0.,side=0.,yield=0.,reverse=0.,tangent=0.,error=0.;
    for(int i=0;i<6200;i++){
        const double x=i<6000?i*.0001:1.1998-i*.0001;
        Response r={};
        for(int h=0;h<11;h++){
            r=copper.integrate({x,y,0.},previous);
            if(mag(r.stress.y)<1.e-8)break;
            y-=r.stress.y/r.C.v.y;
        }
        side=max(side,mag(r.stress.y));
        if(r.next.total>previous.total+1.e-11){
            if(i<6000&&!yield)yield=r.stress.x;
            if(i>=6000&&!reverse)reverse=r.stress.x;
            error=max(error,mag(J2::equivalent(r.stress-copper.back(r.next.plastic))-copper.flow(r.next.total)));
        }
        ut=max(ut,r.stress.x/growth(x));
        if(i==501)report[8]=r.stress.x;
        if(i%21==2){
            V u={x+.0007,y+.0013,.0011};
            const V dir={.34,-.79,.852};
            const V l=copper.integrate(u-dir*.00000001,previous).stress;
            const V h=copper.integrate(u+dir*.00000001,previous).stress;
            const V q=copper.integrate(u,previous).C.apply(dir);
            tangent=max(tangent,((h-l)*50000000.-q).norm()/q.norm());
        }
        previous=r.next;
    }
    report[3]=side;report[4]=yield;report[5]=ut;report[6]=reverse;report[7]=tangent;report[9]=error;
}
}
API void check(){rolling::verify();}

#include "copper-modes.h"
API float *spectrum(){return rolling::acoustic::result;}
API int ring(int station,int type){return rolling::acoustic::modes(station,type);}
