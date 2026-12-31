#pragma once
#include "copper-shell.h"
namespace rolling{
// The carriage's traverse and the pump command are prescribed. Its
// vertical deflection and the free roll's spin must balance the shell
// and bearing reactions at the END of the implicit step.
struct Carriage{
    double y,r,kHH,kRR,kHR,H,R,load,crank,rx,ry,realHeat,brake;
};
static Carriage tool;
static double X,rest,J,spinDamping,inertialFactor,wallFriction;
static bool self;
template<bool tangent>
static inline void addLoad(const Basis &a,const V &F,const Mat &T,V Y={},V R={},bool top=false){
    double coeff[27];
    for(int j=0;j<9;j++){
        const double k=a.f[j];coeff[3*j]=coeff[3*j+1]=k;coeff[3*j+2]=k*a.sg[j];
    }
    for(int j=0;j<9;j++){
        const int id=a.id[j]*3;
        for(int k=0;k<3;k++){
            const int l=3*j+k;
            const double w=coeff[l];
            if(!w)continue;
            const int i=id+k;
            rhs[i].x+=F[k]*w;
            if(tangent){
                if(top){
                    rhs[i].y+=w*Y[k];rhs[i].z+=w*R[k];
                    coupling[i].y+=w*Y[k];coupling[i].z+=w*R[k];
                }
                const V row=V{T.u[k],T.v[k],T.w[k]}*w;
                for(int h=0;h<=j;h++){
                    const int t=a.id[h]*3;
                    addSym(i,t,row.x*coeff[3*h],3*h!=l);
                    if(j!=h||k>0)addSym(i,t+1,row.y*coeff[3*h+1],3*h+1!=l);
                    if(j!=h||k>1)addSym(i,t+2,row.z*coeff[3*h+2],3*h+2!=l);
                }
            }
        }
    }
}
template<bool upper,bool save,bool tangent>
static inline void load(Pad &a,V normal,double indentation,V d){
    // Transport the two components of brush deflection with the
    // rotating contact plane. Store only the recoverable part.
    const V t=upper?V{-normal.y,normal.x,0.}:ex;
    V &old=upper?a.tool:a.base;
    if(indentation<=0.){if(save)old={};return;}
    const double area=a.area*a.t0/a.t;
    const double kn=area*Kpad,kt=kn*.365,fn=kn*indentation;
    const double friction=upper?frictionTool:frictionBed;
    if(upper)d-=V{dx,tool.y-gap,0.};
    const double a0=old.x+d.dot(t)-(upper?tool.r:0.),a1=old.z+d.z;
    const double norm=root(sq(a0)+sq(a1)),bound=fn*friction/kt;
    const bool sliding=norm>bound;
    const double scale=sliding?bound/norm:1.;
    const V brush=t*a0+ez*a1;
    const V F=normal*fn-brush*(kt*scale);
    Mat T=I(kt*scale);
    T.addDyad(normal,normal*(kn-kt*scale));
    if(sliding)T.addDyad(brush,brush*(-kt*scale*1./(norm*norm)));
    if(upper){
        const V Y=T.v,R=T.apply(t);
        tool.kHH+=Y.y;tool.kHR+=R.y;tool.kRR+=R.dot(t);
        tool.H-=F.y;tool.R-=F.dot(t);
        addLoad<tangent>(a,F,T,Y,R,true);
        flow.force-=F.y;flow.horizontal+=F.x;flow.area+=area*(-normal.y);
        flow.spin-=F.dot(t);flow.toolNormal+=fn;
    }else{
        flow.support+=F.y;addLoad<tangent>(a,F,T);
    }
    if(save){
        old={a0*scale,0.,a1*scale};
        const double slip=mag(norm-bound)*(sliding?1.:0.),busy=fn*friction*slip;
        flow.spring+=.5*(kn*sq(indentation)+kt*sq(norm*scale));
        if(upper){
            ++flow.contact;
            flow.pmax=max(flow.pmax,fn/area);
            flow.sliding+=busy;flow.slip+=slip*fn;
            flow.spot+=a.now*fn;
            if(sliding)flow.side+=fn;
            if(fn>flow.peakP){flow.peakP=fn;flow.hot=a.now;}
            float *row=trace+4*traces++;
            row[0]=a.now.x;row[1]=a.now.z;row[2]=-F.y;row[3]=area;
        }else{
            ++flow.under;
            flow.bedSlip+=busy;flow.bed=max(flow.bed,fn/area);
        }
        for(int i=0;i<9;i++){
            auto &v=p[a.id[i]];
            double &wear=upper?v.wear:v.wearBed;
            wear+=a.f[i]*fn*(dt+5.8*slip)/max(1.e-9,v.weight);
        }
    }
    flow.maxPen=max(flow.maxPen,indentation);
}
template<bool save,bool tangent>static void outside(){
    traces=0;flow.minY=1.e6;flow.maxY=-1.e6;flow.clampX=-1.e6;flow.clampN=1.e6;
    for(int id=0;id<nPad;id++){
        auto &a=pads[id];
        if(!save&&!self&&a.old.y>12.&&a.old.y<tool.y-9.)continue;
        const V d=a.difference(),v=a.now=a.old+d;
        if(save){
            double g=0.;
            for(int i=0;i<9;i++)g+=p[a.id[i]].gauge*a.f[i];
            a.oldT=g;
            flow.minY=min(flow.minY,v.y-.5*a.t);flow.maxY=max(flow.maxY,v.y+.5*a.t);
            flow.clampX=max(flow.clampX,v.x);flow.clampN=min(flow.clampN,v.x);
            flow.buckle=max(flow.buckle,v.z+.5*a.t);
        }
        const double r=.5*a.t;
        load<false,save,tangent>(a,ey,r-v.y,d);
        if(plate){
            load<true,save,tangent>(a,-ey,r+v.y-tool.y,d);
        }else{
            const V z={v.x-X,v.y-tool.y-rollRadius,0.};
            const double len=z.norm();
            load<true,save,tangent>(a,z/max(len,.01),r+rollRadius-len,d);
        }
        if(mag(v.x)>stopper-1.5&&v.y<7.){
            // Low end fences on the mounting plate retain a wandering
            // tube. The top corner of a fence is radiused.
            const V radius={min(0.,mag(v.x)-stopper)*sign(v.x),max(0.,v.y-5.42),0.};
            const double h=mag(v.x)-stopper,b=v.y-5.42;
            const V normal=h<0.&&b>0.?radius.unit():h< -b?-ex*sign(v.x):ey;
            const double depth=min(r,wall*.41)-(h<0.&&b>0.?radius.norm():-min(h,-b));
            if(depth>0.){
                const double k=Kpad*a.area;
                Mat T={};T.addDyad(normal,normal*k);
                addLoad<tangent>(a,normal*(k*depth),T);
                flow.nose+=k*depth;
                flow.spring+=.5*k*sq(depth);
                flow.maxPen=max(flow.maxPen,depth);
            }
        }
    }
}

// A fold may close at the throat even before the two sides meet at
// the rim. Couple the approaching sides through the closest point of
// the nonadjacent inner wall in the same material cross-section.
template<bool tangent>static void inside(){
    flow.high=1.e3;
    for(int i=0;i<nx;i++){
        auto row=pads+i*ns;
        for(int j=0;j<ns-3;j++){
            const auto &a=row[j];
            if(a.now.y>20.&&tool.y<13.)continue;
            double best=1.e4,alpha=0.;
            int index=-1;
            for(int r=j+3;r<ns-1;r++){
                if((row[r].v-a.v)*pi*.5*(height-wall)<wall*1.89)continue;
                const V v=a.now-row[r].now;
                if(v.norm2()>100.)continue;
                const V d=row[r+1].now-row[r].now;
                const double t=limit(v.dot(d)/max(.0001,d.norm2()));
                const double dist=(v-d*t).norm2();
                if(dist<best){best=dist;alpha=t;index=r;}
            }
            if(index<0)continue;
            const auto &b=row[index],&c=row[index+1];
            const double beta=1.-alpha,distance=root(best),depth=.5*(a.t+b.t*beta+c.t*alpha)-distance;
            flow.high=min(flow.high,-depth);
            if(depth<=0.)continue;
            const V normal=(a.now-b.now*beta-c.now*alpha)/max(.00001,distance);
            const double k=a.area*Kpad*.48;
            flow.selfPenalty+=k*depth;flow.intersections++;
            flow.maxPen=max(flow.maxPen,depth);
            flow.spring+=.5*k*depth*depth;
            int idx[81],m=0;
            double f[81];
            auto half=[&](const Basis &cell,double a){
                for(int u=0;u<9;u++){
                    if(!cell.f[u])continue;
                    for(int j=0;j<3;j++){
                        idx[m]=3*cell.id[u]+j;
                        f[m++]=cell.f[u]*a*normal[j]*(j==2?cell.sg[u]:1.);
                    }
                }
            };
            half(a,1.);if(beta)half(b,-beta);if(alpha)half(c,-alpha);
            for(int h=0;h<m;h++){
                rhs[idx[h]].x+=k*depth*f[h];
                if(tangent)for(int u=0;u<=h;u++)addSym(idx[h],idx[u],k*f[h]*f[u],u!=h);
            }
        }
    }
}

// Condense the roll's scalar equation before linearization. A freely
// rotating roll may cross the entire stick interval in a single global
// Newton iteration. The torque is monotone for a frozen shell position.
struct MotorTerm{double d,z,k,b;};
static MotorTerm patches[Cmax];
static void freeRoll(){
    if(plate){tool.r=0.;return;}
    int count=0;
    double lo=0.,hi=0.;
    for(int i=0;i<nPad;i++){
        const auto &a=pads[i];
        if(a.old.y<tool.y-9.||mag(a.old.x-X)>rollRadius+9.)continue;
        const V d=a.difference(),v=a.old+d;
        const V z={v.x-X,v.y-tool.y-rollRadius,0.};
        const double length=z.norm(),dist=rollRadius+.5*a.t-length;
        if(dist<=0.)continue;
        const V t=V{-z.y,z.x,0.}/length;
        const double a0=a.tool.x+(d-V{dx,tool.y-gap,0.}).dot(t);
        const double bound=frictionTool*dist/.365;
        patches[count++]={a0,sq(a.tool.z+d.z),Kpad*a.area*.365*a.t0/a.t,bound};
        lo=min(lo,a0);hi=max(hi,a0);
    }
    const double start=rollSpeed*dt;
    lo=min(lo,start);hi=max(hi,start);
    double s=limit(tool.r,lo,hi);
    for(int it=0;it<24;it++){
        const double speed=s/dt,h=root(sq(speed)+144.);
        double r=J*(start-s)/sq(dt)-speed*(spinDamping+skidN/h);
        double k=J/sq(dt)+(spinDamping+skidN*(144./(h*h*h)))/dt;
        for(int j=0;j<count;j++){
            const auto &a=patches[j];
            const double w=a.d-s,q=w*w+a.z;
            if(q<=sq(a.b)){r+=a.k*w;k+=a.k;}
            else{
                const double f=a.k*a.b/root(q);
                r+=f*w;k+=f*a.z/q;
            }
        }
        if(mag(r)<.00005||hi-lo<1.e-10)break;
        if(r>0.)lo=s;else hi=s;
        s+=r/k;
        if(s<lo||s>hi)s=.5*(lo+hi);
    }
    tool.r=s;
}

template<bool save,bool tangent>
static bool residual(){
    flow={};
    if(tangent)K.clear(D,self?9*S:6*S+8);
    const double diss=drag*dt;
    for(int i=0;i<N;i++){
        auto &z=p[i];
        const double k=z.mass*inertia;
        const V net=(z.v*dt-z.du*(1.+diss))*k-ey*(z.mass*gravity);
        for(int j=0;j<3;j++){
            const int m=3*i+j;
            coupling[m]={};rhs[m]={net[j],0.,0.};
            if(tangent)K.h[m][0]=k*(1.+diss)+softening;
        }
    }
    if(!form<save,tangent>())return false;
    freeRoll();
    const double a=tool.r/dt;
    const double b=spinDamping*a,at=root(a*a+12.*12.);
    const double drag=b+skidN*a/at;
    tool.H=(rest-tool.y)*driveK;
    tool.R=J*(dt*rollSpeed-tool.r)/sq(dt)-drag;
    tool.kRR=J/sq(dt)+(spinDamping+skidN*(144./(at*at*at)))/dt;
    tool.brake=tool.r*drag;
    tool.kHH=driveK;tool.kHR=0.;
    outside<save,tangent>();
    if(self)inside<tangent>();
    double l2=0.,inf=0.;
    for(int j=0;j<D;j++){l2+=sq(rhs[j].x);inf=max(inf,mag(rhs[j].x));}
    flow.error=root(l2);flow.shift=inf;
    return true;
}
static double incr,relax,du[Dmax],prevRhs[Dmax],savedR,savedY,dirY,dirR,descent,alpha;
static int newtons;
static void change(double a){
    tool.y+=dirY*a;tool.r+=dirR*a;
    for(int i=0;i<N;i++)p[i].du+=V{du[3*i],du[3*i+1],du[3*i+2]}*a;
}
static double slope(){
    double f=dirY*tool.H+dirR*tool.R;
    for(int i=0;i<D;i++)f+=du[i]*rhs[i].x;
    return f;
}
static bool correct(double ceiling){
    for(int i=0;i<D;i++)prevRhs[i]=rhs[i].x;
    if(!K.factor())return false;
    K.solve(rhs);
    double yy=tool.kHH,rr=tool.kRR,yr=tool.kHR;
    double fy=tool.H,fr=tool.R;
    for(int j=0;j<D;j++){
        const V u=coupling[j],v=rhs[j];
        yy-=u.y*v.y;rr-=u.z*v.z;yr-=u.y*v.z;
        fy+=u.y*v.x;fr+=u.z*v.x;
    }
    const double wy=yy-yr*yr/rr;
    double dh=driveK?(fy-yr*fr/rr)/wy:0.;
    if(driveK&&rest<stop)dh=max(dh,stop-tool.y);
    const double dr=(fr-yr*dh)/rr;
    double err=max(mag(dh),0.);
    for(int i=0;i<D;i++){
        auto &v=rhs[i];v.x+=v.y*dh+v.z*dr;
        err=max(err,mag(v.x));
    }
    if(!(err<1.e4&&rr>0.&&wy>=-.001))return false;
    savedR=tool.r;savedY=tool.y;dirY=dh;dirR=dr;
    double d=dh*tool.H+dr*tool.R;
    for(int i=0;i<D;i++){du[i]=rhs[i].x;d+=du[i]*prevRhs[i];}
    descent=d;alpha=min(relax,ceiling/max(1.e-12,err));
    incr=err;
    return true;
}

static double oldHorizontal,vGap;
static void commit(double newOil){
    const double speed=tool.r/dt;
    const double work=-.5*(flow.force+last)*(tool.y-gap);
    const double side=.5*dx*(flow.horizontal+oldHorizontal);
    inWork+=work;travelWork+=side;
    turnLoss+=tool.brake;
    slideLoss+=flow.sliding;bedLoss+=flow.bedSlip;heatWork+=flow.plastic;
    double kinetic=0.,potential=0.,dis=.5*J*sq(speed-rollSpeed),highest=0.;
    for(int i=0;i<N;i++){
        auto &z=p[i];
        const V v=z.du/dt;
        const double m=z.mass*inertialFactor;
        dis+=m*(.5*(v-z.v).norm2()+drag*dt*v.norm2());
        z.x+=z.du;z.v=v;z.du={};
        kinetic+=.5*m*v.norm2();potential+=z.mass*gravity*z.x.y;
        highest=max(highest,v.norm());
    }
    for(int i=0;i<nPad;i++){auto &a=pads[i];a.old=a.now;a.t=a.oldT;}
    dampingWork+=dis;
    const double roller=.5*J*sq(speed);
    if(flow.toolNormal>0.)flow.spot=flow.spot/flow.toolNormal;
    oil=newOil;oldHorizontal=flow.horizontal;
    vGap=(tool.y-gap)/dt;
    gap=tool.y;toolX=X;roll+=tool.r;rollSpeed=speed;
    last=flow.force;peak=max(peak,last);
    elapsed+=dt;
    const double loadError=driveK?gap>stop+1.e-7?mag(tool.H):max(tool.H,0.):0.;
    stats[0]=elapsed;stats[1]=last;stats[2]=flow.support;stats[3]=flow.area;
    stats[4]=flow.sliding;stats[5]=flow.bedSlip;stats[6]=flow.horizontal;
    stats[7]=flow.contact;stats[8]=flow.maxPen;stats[9]=flow.pmax;
    stats[10]=kinetic;stats[11]=flow.elastic;stats[12]=potential;stats[13]=roller;stats[14]=flow.spring;
    stats[15]=inWork;stats[16]=travelWork;stats[17]=heatWork;stats[18]=slideLoss;
    stats[19]=bedLoss;stats[20]=turnLoss;stats[21]=dampingWork;
    stats[22]=highest;stats[23]=traces;stats[24]=flow.peakM;stats[25]=flow.strain;
    stats[26]=flow.minJ;stats[27]=flow.maxJ;stats[28]=flow.stretch/totalVolume;
    stats[29]=roll/rollRadius;stats[30]=rollSpeed;stats[31]=X;stats[32]=dx/dt;
    stats[33]=height-gap;stats[34]=flow.minY;stats[35]=flow.maxY;
    stats[36]=2.*flow.buckle;stats[37]=flow.clampN;stats[38]=flow.clampX;
    stats[39]=flow.plastic;stats[40]=flow.rate;stats[41]=flow.toolNormal;
    stats[42]=flow.side;stats[43]=flow.slip;stats[44]=flow.spot.x;stats[45]=flow.spot.y;stats[46]=flow.spot.z;
    stats[47]=flow.selfPenalty;stats[48]=flow.high;stats[49]=flow.nose;stats[50]=flow.spin;
    stats[51]=incr;stats[52]=newtons;stats[53]=flow.error;stats[54]=flow.shift;
    stats[55]=tool.R;stats[56]=loadError;stats[57]=peak;stats[58]=mass*1.e6;
    stats[59]=flow.volume;stats[60]=flow.under;stats[61]=tool.brake;stats[62]=tool.H;
}
static int integrate(double h,double target,double tx,double k,int budget,int must){
    dt=h;X=tx;dx=X-toolX;
    rest=height-target;driveK=k;
    inertia=inertialFactor/sq(dt);
    self=min(gap,rest)<19.;
    const double delta=max(mag(gap-rest),mag(dx)*.145),cut=max(.42,min(1.1,delta*1.4));
    const double f=dt*min(1.,.49/max(.0001,stats[22]*dt));
    tool.y=k?max(stop,limit(gap+vGap*dt,rest-.025,rest+1.25)):rest;
    tool.r=!plate&&last>15.?-dx+dt*.24*(rollSpeed+dx/dt):rollSpeed*dt;
    for(int i=0;i<N;i++)p[i].du=p[i].v*f;
    relax=1.;incr=1.;
    int cuts=0;
    for(newtons=0;newtons<budget;newtons++){
        if(!residual<false,true>())return -2;
        if(newtons>0&&slope()<-.72*descent&&alpha>1.e-4&&descent>0.000001&&cuts<budget/2){
            const double frac=limit(descent/(descent-slope()),.04,.75);
            change((frac-1.)*alpha);alpha*=frac;
            cuts++;continue;
        }
        const double worst=flow.error+mag(tool.R)+(k?tool.y>stop+1.e-7?mag(tool.H):max(0.,tool.H):0.);
        if(worst<.15||(newtons>0&&worst<2.4&&incr<.00038))break;
        if(!correct(cut))return -3;
        change(alpha);
    }
    if(newtons==budget&&!residual<false,false>())return -5;
    if((flow.error>12.||flow.rate>.027||mag(tool.R)>14.||(k&&tool.y>stop+.000001&&mag(tool.H)>2.5))&&!must)return -1;
    if(k&&flow.force>pressureLimit&&must<2){
        stats[67]=flow.force;
        return -9;
    }
    if(!residual<true,false>())return -6;
    commit(target);
    return newtons+1;
}
}
