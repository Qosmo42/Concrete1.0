#pragma once
#include "coil-contact.h"
namespace coil {
// Newmark integration with high-frequency dissipation above the motion
// bandwidth. The corresponding undamped tangent is used for sound.
constexpr double beta=.3721,gamma=.72,drag=.0000094;
static Twist predicted[MAX];
static double inv,rate,gravityEnergy,kinetic,accum,work,prior,stopD,peakResidual;
static double damping;
inline void prepare(double stepSize){
    dt=stepSize;rate=gamma/(beta*dt);inv=1./(beta*dt*dt);
    for(int i=0;i<=N;i++){
        Section &a=X[i];a.base();
        predicted[i]=a.velocity*dt+a.acc*((.5-beta)*dt*dt);
    }
}
inline void build(bool commit,bool dynamic=true,bool contact=true){
    K.clear(N+1);press=ramK=0;
    stored=loss=0;
    if(commit){rec={};readFronts();kinetic=gravityEnergy=0.;}
    for(int i=0;i<=N;i++){
        Section &a=X[i];
        rhs[i]={};B[i]={};
        if(dynamic){
            const Twist inc=a.increment();
            const Twist accel=(inc-predicted[i])*inv;
            const Twist velocity=a.velocity+(a.acc*(1.-gamma)+accel*gamma)*dt;
            const double z=2.48;
            rhs[i].v=(ey*(-gravity)-accel.v-velocity.v*z)*a.mass;
            rhs[i].r=(accel.r+velocity.r*z)*(-a.inertia);
            K.diag[i].a=I((inv+z*rate)*a.mass);
            K.diag[i].d=I((inv+z*rate)*a.inertia);
            if(commit){
                a.velocity=velocity;a.acc=accel;
                gravityEnergy+=a.mass*gravity*a.x.y;
                kinetic+=.5*(a.mass*velocity.v.norm2()+a.inertia*velocity.r.norm2());
                squeezing[i]=rub[i]=0.;
            }
        }
    }
    for(int i=0;i<N;i++){
        Block edge;
        fiber[i].assemble(X[i],X[i+1],rhs[i],rhs[i+1],K.diag[i],edge,K.diag[i+1],
                          dynamic?drag/dt:0.,stored,loss,commit);
        K.add(i+1,i,edge);
    }
    if(contact){
        for(int i=0;i<=N;i++){
            if(i<segments+2||i>N-segments-2)pad(i,commit);
            if(i<=N-segments)turns(i,commit);
        }
    }
}

inline double maxResidual(){
    double err=0.;
    for(int i=0;i<=N;i++)err=max(err,max(rhs[i].v.norm2(),rhs[i].r.norm2()/sq(r)));
    return root(err);
}

inline int iter(double target,double k,double relief){
    for(int i=0;i<=N;i++)X[i].move(predicted[i]);
    const bool free=k>0.;
    if(!free)depth=target;
    else depth=limit(depth+limit((target-depth)-prior/k,-.4,.4),0.,stop);
    double last=1.e32;
    for(int it=0;it<22;it++){
        build(false);
        double err=maxResidual();
        double imbalance=0.;
        if(free){
            imbalance=min(relief,k*(target-depth))-press;
            if((depth>=stop&&imbalance>0.)||(depth<=0.&&imbalance<0.))imbalance=0.;
            err=max(err,mag(imbalance));
        }
        if(err<.00125+min(.023,.000006*press))return it;
        K.factor();K.substitute(rhs);
        double change=0.;
        if(free){
            double a=0.,b=0.;
            for(int i=0;i<=N;i++)sol[i]=B[i];
            K.substitute(sol);
            for(int i=0;i<=N;i++){
                a+=B[i].dot(rhs[i]);b+=B[i].dot(sol[i]);
            }
            // q_predicted = q - Bᵀ K⁻¹ rhs + (Kram - Bᵀ K⁻¹ B) Δz
            const double stiffness=max(.000001,ramK-b);
            const double normal=press-a;
            const double hydraulic=((target-depth)*k-normal)/(stiffness+k);
            if(k*(target-depth-hydraulic)>relief)
                change=limit((relief-normal)/stiffness,0.-depth,target-depth);
            else change=hydraulic;
            change=limit(change,-depth,stop-depth);
            for(int i=0;i<=N;i++)rhs[i]+=sol[i]*change;
        }
        double multiplier=it>6?.747:1.;
        if(it>2&&err>last*1.087)multiplier=.456;
        last=err;
        double inc=0.;
        for(int i=0;i<=N;i++)inc=max(inc,max(rhs[i].v.norm2(),sq(r)*rhs[i].r.norm2()));
        if(inc>sq(.74))multiplier=min(multiplier,.74/root(inc));
        depth+=change*multiplier;
        for(int i=0;i<=N;i++)X[i].move(rhs[i]*multiplier);
    }
    return 22;
}
inline double stepOnce(double stepSize,double target,double k,double relief,bool retry){
    const double old=depth;
    prepare(stepSize);
    int iterations=iter(target,k,relief);
    if(iterations==22){
        build(false);
        double err=maxResidual();
        if(retry&&err>.37){
            depth=old;
            for(int i=0;i<=N;i++){X[i].x=X[i].start;X[i].R=X[i].orig;}
            return -1.;
        }
    }
    const double before=kinetic;
    build(true);
    damping+=2.48*dt*(kinetic+before);
    elapsed+=dt;
    step++;
    accum+=rec.wireSlip+rec.seatSlip+loss;
    work+=.5*(press+prior)*(depth-old);prior=press;
    const double resid=maxResidual();
    peakResidual=max(peakResidual,resid);
    auto p=report;
    p[0]=depth;p[1]=press;p[2]=rec.bottom;p[3]=rec.area;p[4]=rec.seatSlip;p[5]=rec.wireSlip;
    p[6]=rec.contacts;p[7]=rec.seat;p[8]=rec.overlap;p[9]=rec.inner;p[10]=gravityEnergy;
    p[11]=stored;p[12]=kinetic;p[13]=accum;p[14]=work;p[15]=elapsed;p[16]=iterations;
    p[17]=resid;p[18]=step;p[19]=rec.normalEnergy;p[20]=loss;p[21]=rec.nTrace;
    p[22]=rec.newTouches;p[23]=rec.clash;p[24]=rec.strongId;p[25]=rec.here.x;p[26]=rec.here.y;p[27]=rec.here.z;
    p[28]=rec.scratch;p[29]=rec.slipId;p[30]=rec.where.x;p[31]=rec.where.y;p[32]=rec.where.z;
    p[33]=mass*gravity;p[34]=peakResidual;
    double peak=0.,speed=0.,torque=0.,bend=0.,rel=0.;
    double top=0.,lower=0.;
    for(int i=0;i<=N;i++){
        auto &x=X[i];auto &s=surf[i];
        speed=max(speed,x.velocity.v.norm());
        if(i<N){
            auto &f=fiber[i];
            torque=max(torque,mag(f.torque));
            bend=max(bend,f.bending);
        }
        if(i<=N-segments)rel+=squeezing[i]>.01?surf[i].arc:0.;
        const double radius=r*root(max(0.,1.-sq(x.R.apply(x.tangent.unit()).y)));
        const double lip=s.width>0.?s.edge*x.R.apply(s.upright).y+s.width*mag(x.R.apply(s.radial).y):radius;
        if(s.side<0.)top=max(top,x.x.y+lip);
        else lower=min(lower,x.x.y-lip);
        peak=max(peak,x.x.x*x.x.x+x.x.z*x.x.z);
    }
    p[35]=speed;p[36]=torque;p[37]=bend;p[38]=rel;p[39]=root(peak);p[40]=top;p[41]=lower;
    p[42]=damping;
    p[43]=newborn;p[44]=birthWork;p[45]=lead;p[46]=sourcePoint.x;p[47]=sourcePoint.y;p[48]=sourcePoint.z;
    p[49]=landing;p[50]=footID;p[51]=footAt.x;p[52]=footAt.y;p[53]=footAt.z;
    for(int i=0;i<=N-segments;i++)if(squeezing[i]>0.)attached[i]=elapsed;
    return depth;
}
}
