#include "steel-heat.h"

namespace forge {
static float footprint[2][3*capacity];
inline void describe(){
    volume=0;
    double bulk=0,outer=0,mean=0,totalStrain=0;
    minTemp=1.e10;peakTemp=-1.e10;
    for(int j=0;j<=nz;j++)for(int i=0;i<=nr;i++){
        int k=idx(i,j);const Vertex &p=point[k];
        double e=0,n=0;
        for(int u=max(0,i-1);u<=min(nr-1,i);u++)for(int v=max(0,j-1);v<=min(nz-1,j);v++){
            e+=cell[u+nr*v].plastic;n++;
        }
        field[k]={float(p.x.r),float(p.x.z),float(p.temperature),float(e/n)};
        if(i<nr&&j<nz){
            double v=ring(k);volume+=v;
            totalStrain+=v*cell[i+nr*j].plastic;
        }
        minTemp=min(minTemp,p.temperature);
        peakTemp=max(peakTemp,p.temperature);
        outer=max(outer,p.x.r);
        bulk+=p.temperature*p.capacity;
        mean+=p.capacity;
    }
    meanTemp=bulk/mean;
    for(int s=0;s<2;s++){
        for(int i=0;i<foot[s];i++){
            footprint[s][3*i]=float(point[edge(s,i+1)].x.r);
            footprint[s][3*i+1]=float(traction[s][i]);
            footprint[s][3*i+2]=float(sliding[s][i]);
        }
        for(int i=0;i<nd;i++)dieTemp[s*nd+i]=float(die[s][i].temperature);
    }
    stats[0]=load;stats[1]=volume;stats[2]=float(h);stats[3]=outer;
    stats[4]=deformation;stats[5]=shearLoss;stats[6]=velocity;stats[7]=meanRate;
    stats[8]=point[edge(0,foot[0])].x.r;stats[9]=point[edge(1,foot[1])].x.r;
    stats[10]=meanStress;stats[11]=strainPeak;stats[12]=meanTemp;
    stats[13]=minTemp;stats[14]=peakTemp;stats[15]=minimumJac;
    stats[16]=condition;stats[17]=projection-1.;stats[18]=residual;stats[19]=forceResidual;
    stats[20]=totalStrain/volume;stats[21]=indexRate;stats[22]=inputHeat;
    stats[23]=lossAir;stats[24]=lossDie;stats[25]=initialVolume;
    stats[26]=weight;stats[27]=iteration;stats[28]=maxHeatError;
    stats[29]=bulk;stats[30]=initialVolume*cp*rho;
    stats[31]=gain[0];stats[32]=gain[1];stats[33]=divisions;
    stats[34]=lastFlux[0];stats[35]=lastFlux[1];
    stats[36]=point[idx(0,0)].temperature;stats[37]=point[idx(0,nz)].temperature;
    stats[38]=die[0][0].temperature;stats[39]=die[1][0].temperature;
    stats[40]=initialBulk;stats[41]=computedHeat;
    stats[42]=stressResidual;stats[43]=volumeError;stats[44]=contactLow;stats[45]=foot[0];stats[46]=foot[1];stats[47]=active[0];stats[48]=active[1];
    stats[49]=inside[0];stats[50]=inside[1];
    stats[51]=point[edge(0,0)].x.r;stats[52]=point[edge(1,0)].x.r;
    stats[53]=capacity;
    stats[54]=bridgeGap;
}
}
#if defined(PRESS_RING)
API void bore(double radius){forge::initialBore=radius;}
#endif
API void start(double R,double H,double T,double Td,double C,double m,double transfer){
    using namespace forge;
    initialR=radius=R;initialH=h=H;initialTemp=T;initialDie=Td;
    carbon=C;friction=m;HTC=transfer;
    initialVolume=PI*(sq(R)-sq(initialBore))*H;initialVolume=max(initialVolume,1.);
    weight=rho*initialVolume;
    lossAir=lossDie=inputHeat=0.;
    projection=minimumJac=1.;
    load=deformation=shearLoss=meanStress=velocity=0;
    initialized=false;volumeError=0;active[0]=active[1]=foot[0]=foot[1]=nr;
    inside[0]=inside[1]=innerContact[0]=innerContact[1]=0;
    bridgeGap=0.;
    for(int j=0;j<=nz;j++)for(int i=0;i<=nr;i++){
        point[idx(i,j)]={{initialBore+i*(R-initialBore)/nr,j*H/nz},T,0,0,0};
    }
    for(int j=0;j<nz;j++)for(int i=0;i<nr;i++){
        const int k=idx(i,j);
        double v=ring(k);
        Cell &c=cell[i+nr*j];
        c={};c.volume=v;
        const double u=i+nr*initialBore/(R-initialBore);
        const double l=v*(3.*u+1.)/(12.*u+6.);
        point[k].volume+=l;point[k+nr+1].volume+=l;
        point[k+1].volume+=v*.5-l;point[k+nr+2].volume+=v*.5-l;
    }
    for(auto &p:point)p.capacity=p.volume*rho*cp;
    for(auto &line:traction)for(auto &p:line)p=0;
    for(auto &line:sliding)for(auto &p:line)p=0;
    thermalStart();
    describe();
}
API void setUniform(double strain,double temp){
    for(auto &p:forge::point)p.temperature=temp;
    for(auto &c:forge::cell)c.plastic=strain;
    forge::thermalStart();
}
API void coolSkin(double loss){
    using namespace forge;
    for(auto &p:point){
        const RZ u=p.x;
        p.temperature-=loss*(ex(-(initialR-u.r)/2.17)+.65*ex(-min(h-u.z,u.z)/2.69));
        if(initialBore>0.)p.temperature-=loss*.82*ex(-(u.r-initialBore)/2.17);
    }
    thermalStart();
    describe();
}
API double flowStress(double strain,double temp,double rate){
    return forge::law(forge::strength(temp,strain),rate);
}
API double solve(double speed,int iterations){
    using namespace forge;
    velocity=max(.006,speed);
    minimize(iterations);recover();describe();
    return load;
}
API void commit(double closure){
    using namespace forge;
    const double increment=h*ln(h/(h-closure));
    move(closure);
    if(closure>0)for(auto &c:cell)c.plastic+=c.rate*increment/velocity;
    describe();
}
API void update(double time,double closure,double force,double mean){
    forge::thermal(time,closure,force,mean>=0.?mean:force);
    commit(closure);
}
API void* data(int k){
    if(k==0)return forge::stats;
    if(k==1)return forge::field;
    if(k==2)return forge::footprint;
    if(k==3)return forge::dieTemp;
    if(k==4)return forge::v;
    return nullptr;
}
