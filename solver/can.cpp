#include "can-tools.h"
#include "can-self.h"
namespace soda {
static double maxDx,totalWork;
static double inertia,massScale,drag,maxIter=14.,tolerance=.01;
static double minArea,kinetic;
static V source[nv];
static Mat base[nv];
static double errorLoad,hydraulic,shift,lastForce,avgForce;
static bool tripped,stopped;
inline double mismatch(double g,double load){
    // Evaluate the inequality on inactive contacts and the tensile
    // residual on contacts that must separate in the new configuration.
    double lost=0.,raised=0.;
    for(int i=0;i<nv;i++){
        auto &p=stop[i];
        if(p.side<0){
            V x=node[i].x+du[i],n;
            if(x.y>1.&&x.y<g-1.3)continue;
            bool top=x.y>g*.5;
            double t=i<sectors?foot:i>=rows*sectors?lip:.5*node[i].thickness;
            double c=(top?tool(x,n):x.y)-t;
            if(c<0.)lost+=(-c)*(i<sectors||i>=rows*sectors?5550.:2680.);
        }else{
            const double c=p.C+p.n.dot(du[i])-(p.side?p.n.y*shift:0.);
            if(c>0.)raised+=c*p.k;
        }
    }
    return lost+raised;
}
inline void couple(double target,double stiffness,double ceiling,double lower){
    const double old=gap;
    errorLoad=0.;
    tripped=stopped=false;
    shift=stiffness>0.?max(lower,target+max(0.,lastForce)/stiffness):target;
    ram::solves=0;
    for(int i=0;i<nv;i++){source[i]=b[i];base[i]=diagonal[i];}
    for(int pass=0;pass<6;pass++){
        if(pass>0)for(int i=0;i<nv;i++){b[i]=source[i];diagonal[i]=base[i];}
        gap=old+shift;
        for(int i=0;i<nv;i++)lift[i]=ey*((node[i].mass)*inertia);
        tools(shift);
        if(tripped&&ram::K>1.)ram::scale(target,0.,ceiling);
        else if(stopped)ram::scale(lower,-1.);
        else ram::scale(target,stiffness);
        solve(pass?max(8,int(maxIter)*5/8):int(maxIter),tolerance);
        ram::solves++;
        shift=ram::motion();
        gap=old+shift;
        hydraulic=ram::C+ram::dot(du)-ram::K*shift;

        if(shift<lower-1.e-8&&!stopped){
            shift=lower;stopped=true;tripped=false;
            if(pass<5)continue;
        }
        if(!tripped&&hydraulic>ceiling+1.e-6){
            tripped=true;stopped=false;
            if(pass<5)continue;
        }
        if(stiffness<0.&&target>0.&&ram::count==0)break;
        errorLoad=mismatch(gap,hydraulic);
        double threshold=tripped||hydraulic>.95*ceiling?max(.07,.0005*ceiling):min(max(26.,.088*hydraulic),max(2.,.037*ceiling));
        if(stiffness<0.)threshold=max(.18,.04*hydraulic);
        if(errorLoad<=threshold)break;
    }
    lastForce=hydraulic;
}
inline void advance(double step,double motion,double stiffness=-1.,double load=1.e20,double lower=-1.e20){
    epoch++;time+=step;
    // Particle masses are grams, effective stiffness is N per mm.
    inertia=massScale*1.e-6/(step*step);
    stretch={};buckle={};hStep=step;
    const double old=gap;
    membrane=bending=peakStress=peakAngle=toolEnergy=kinetic=0.;
    for(int i=0;i<nv;i++){
        diagonal[i]={};force[i]={};
    }
    for(int i=0;i<np;i++)links[i].m={};
    minArea=1.e20;peakStrain=0.;
    for(auto &t:face){
        double d=formFace(t);
        peakStrain=max(peakStrain,d);
        minArea=min(minArea,t.metric);
    }
    for(auto &e:edge)formHinge(e);
    nc=0;
    for(int i=0;i<nv;i++){
        auto &p=node[i];
        const double m=(p.mass)*inertia;
        diagonal[i]+=I(m);
        b[i]=force[i]+p.v*(m*(1.-drag)*step);
        b[i].y-=.00981*p.mass;
        du[i]=p.v*(stiffness<0.?step*0.22:step);
    }
    self::collect();
    couple(motion,stiffness,load,lower-old);
    motion=shift;
    self::guard();
    if(stiffness<0.&&motion>0.)seat(inertia,(1.-drag)*step);
    moveRim(lid[0]);moveRim(lid[1]);
    pressures(motion);
    maxDx=0;
    for(int k=0;k<nv;k++){
        if(k>=sectors&&k<rows*sectors)node[k].x+=du[k];
        node[k].v=du[k]/step;
        kinetic+=.5*inertia*node[k].mass*du[k].norm2();
        maxDx=max(maxDx,du[k].norm2());
    }
    maxDx=root(maxDx);
    totalWork-=.5*(avgForce+forceTop)*motion;avgForce=forceTop;
}
// Divergence theorem for the sealed part of the instantaneous shell.
// Both rigid circles close the open rim; account for the domed base,
// the recessed panel and the half gauge inside the midsurface.
inline void cavity(){
    double six=0.;
    for(auto &f:face){
        const V a=node[f.id[0]].x,d=node[f.id[1]].x,c=node[f.id[2]].x;
        six+=a.dot(d.cross(c));
    }
    for(int i=0;i<sectors;i++){
        int j=(i+1)%sectors;
        six-=lid[0].center.dot(node[i].x.cross(node[j].x));
        six+=lid[1].center.dot(node[rows*sectors+i].x.cross(node[rows*sectors+j].x));
    }
    const double bottom=pi*(baseRadius*baseRadius*1.03+23.83*23.83*3.18);
    const double top=pi*lipRadius*lipRadius*1.72;
    double v=six/6.-bottom-top-.5*volume;
    const Cap &c=lid[1];
    V port=c.center-c.n*1.41+c.w*11.44,n;
    double open=0.;
    for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){
        if(i*i+j*j>5)continue;
        V p=port+c.u*(3.63*i)+c.w*(2.89*j);
        open+=ramp(.613,10.27,tool(p,n));
    }
    probes[68]=v*.001;
    probes[69]=open/21.;
    probes[70]=port.x;probes[71]=port.y;probes[72]=port.z;
}
inline void describe(){
    cavity();
    for(int i=0;i<nv;i++){
        V x=node[i].x;
        out[i]={float(x.x),float(x.y),float(x.z),float(wear[i])};
    }
    probes[0]=forceTop;probes[1]=forceBed;
    probes[2]=membrane;probes[3]=bending;
    probes[4]=plasticWork;probes[5]=bendWork;
    probes[6]=totalWork;probes[7]=slidingWork;
    probes[8]=maxDx;probes[9]=peakStress;probes[10]=peakAngle;
    probes[11]=peakStrain;probes[12]=minArea;probes[13]=kinetic;
    probes[14]=mass;probes[15]=residual;probes[16]=iterations;
    probes[17]=defect;probes[18]=failure;
    probes[19]=nTop;probes[20]=nBed;
    probes[21]=lid[1].center.x;probes[22]=lid[1].center.y;
    probes[23]=lid[1].center.z;probes[24]=lid[1].n.y;
    probes[25]=time;probes[26]=gap;
    probes[27]=self::nt;probes[28]=nc;probes[29]=self::worst;probes[30]=self::repairs;
    probes[39]=self::worstAfter;probes[40]=self::nCap;probes[41]=self::normalEnergy;probes[42]=self::frictionWork;
    probes[45]=hydraulic;probes[46]=ram::solves;probes[47]=tripped;probes[48]=stopped;probes[49]=shift;probes[50]=errorLoad;
    probes[51]=patch;
    for(int j=0;j<2;j++){
        const auto &t=j?stretch:buckle;
        V p=t.x/max(.000001,t.work);
        float *d=probes+52+j*7;
        d[0]=p.x;d[1]=p.y;d[2]=p.z;
        d[3]=t.work;d[4]=t.velocity;d[5]=t.release;d[6]=t.folds;
    }
    probes[66]=self::pressureCount;
    probes[67]=toolEnergy;
    probes[43]=self::nEE;probes[44]=self::nVF;
}
}
API int size(int k){return k==0?soda::nv:k==1?soda::nf:soda::ne;}
API void* data(int k){
    using namespace soda;
    if(k==0)return out;
    if(k==1)return probes;
    if(k==2)return measure;
    return nullptr;
}
API void start(double x,double r,double f,double scale,double damp,int iters,double tolerancePCG){
    using namespace soda;
    offset=x;radius=r;friction=f;massScale=scale;drag=damp;maxIter=iters;tolerance=tolerancePCG;
    totalWork=slidingWork=lastForce=avgForce=self::frictionWork=0.;
    for(auto &v:wear)v=0.;
    forceTop=forceBed=patch=nTop=nBed=0;
    for(auto &v:probes)v=0.;
    make();self::connect();organize();describe();
}
API double advance(double dt,double dy){
    soda::advance(dt,dy);
    soda::describe();
    return soda::forceTop;
}
API double pump(double dt,double target,double stiffness,double ceiling,double lower){
    using namespace soda;
    advance(dt,target-gap,stiffness,ceiling,lower);
    describe();
    return gap;
}
