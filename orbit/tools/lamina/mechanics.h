#pragma once
#include "geometry.h"
#if defined(FRIED) || defined(CORE_WAX)
#include <cstdlib>
static double parameter(const char *key,Real value){
    auto p=std::getenv(key);return p?std::atof(p):value;
}
#endif
#ifdef CORE_WAX
static const Real cohesionLoss=parameter("AXIAL",.142);
static const Real shearLag=parameter("DELAY",.00087);
static const Real bendLag=parameter("BEND",.00052);
static const Real coreDrag=parameter("DRY",6.38);
static const Real jacketStrength=parameter("BRIDGE",.151);
static const Real jacketTravel=parameter("PEEL",2.16);
#endif
#ifdef FRIED
static const Real energyRate=parameter("GF",.043);
static const Real processTime=parameter("PROCESS",.000431);
static const Real ligamentDamping=parameter("LAG",.000423);
static const Real compactionRate=parameter("CRUSH",2.57);
static const Real ductile=parameter("BRIDGE",1.);
static const Real boost=parameter("BOOST",0.);
static const Real crushDrag=parameter("CREEP",.054);
static const Real recoil=parameter("RECOIL",0.);
static const Real carryLoad=parameter("NORMAL",1.);
#ifndef SURFACE_LOAD
static const Real share=parameter("BRACE",0.);
#endif
#endif
#include "wax.h"
#ifdef COATED
#include "../dragee/cell.h"
#else
struct Plate {
    V position,velocity,omega;
    Q q;
    Real invMass=0,half=.65,radius=0;
    M inertiaLocal,ii,rot;
    Real crush=1,normalImpulse=0,area=0,weak=1;
#ifdef FRIED
    Real normalWork=0,sliding=0,impact=0,peak=0,scar=0;
    Real scale=1.,restMass=0.;
#ifndef SURFACE_LOAD
    Real inherited=0.;
#endif
    // In a slowly loading compressed bed use local numerical inertia to
    // regularise the incremental near-static solve. Gravity and the
    // inertias of airborne pieces retain their original physical values.
    void quasistatic(Real dt,Real gravity){
#ifdef SURFACE_LOAD
        Real q=normalImpulse*1.e-6/(dt*carryLoad*(.003+.0005*area));
#else
        Real q=(normalImpulse+share*inherited)*1.e-6/(dt*carryLoad*(.003+.0005*area));
        inherited=0.;
        Real was=scale;
#endif
        Real wanted=1.+boost*(q/(1.+q));
        scale+=(wanted-scale)*(wanted>scale?.814:.415);
        invMass=restMass/scale;
        Real damp=1./(1.+(1.-1./scale)*crushDrag);
#ifndef SURFACE_LOAD
        // Do not inject energy into a transient by attaching a loaded
        // mass to a fast edge. A co-moving constant component is free.
        if(share>0&&scale>was){
            Real k=sqrt(was/scale);
            omega=omega*k;
            if(mag(velocity)>96.){
                V transport=unit(velocity)*96.;
                velocity=transport+(velocity-transport)*k;
            }
        }
#endif
        velocity=velocity*damp;
        omega=omega*damp;
        velocity.y-=dt*gravity/scale;
    }
#endif
#ifdef CORE_WAX
    Real rolling=0,sliding=0,collision=0,clampForce=0;
    Real axial=0,lateral=0;
    // True homogeneous elliptical section. The principal directions of
    // the updated shape need not coincide with the material axes.
    void refresh(){
        const auto& f=plastic;
        const Real u=axial*f.yy*f.yy;
        const Real a=lateral*(f.xx*f.xx+f.xz*f.xz);
        const Real d=lateral*(f.zz*f.zz+f.xz*f.xz);
        const Real b=lateral*f.xz*(f.xx+f.zz);
        const Real inv=1./((u+a)*(u+d)-b*b);
        inertiaLocal={{(a+u)*inv,0,b*inv},{0,1./(a+d),0},{b*inv,0,(u+d)*inv}};
    }
#endif
    int n=0,layer=-1;
    V local[Convex::capacity];
    Convex shape;
    Wax plastic;
    void read(std::istream& in){
        Real mass;V moments;Real xz;
        in>>layer>>position>>q.v>>q.w>>mass>>moments>>xz>>area>>half>>weak>>n;
        invMass=1./mass;M localInertia=diagonal(moments);
#ifdef FRIED
        restMass=invMass;
#elif defined(CORE_WAX)
        lateral=.5*moments.y;axial=moments.x-lateral;
#endif
        localInertia.x.z=localInertia.z.x=xz;
        inertiaLocal=localInertia.inverseSym();
        assert(n>=3&&n<=Convex::capacity);
        for(int j=0;j<n;j++){in>>local[j];radius=max(radius,mag(local[j]));}
        radius+=half;
    }
    void update(){
        rot=rotation(q);
#ifdef CORE_WAX
        if(invMass!=0)refresh();
#endif
        M r=rot*inertiaLocal;
        ii=outer(r.x,rot.x)+outer(r.y,rot.y)+outer(r.z,rot.z);
#ifdef FRIED
        ii=ii*(1./scale);
#endif
#ifdef CORE_WAX
        V polygon[Convex::capacity];
        for(int i=0;i<n;i++)polygon[i]=plastic.map(local[i]);
        shape.build(polygon,n,position,rot,half*plastic.yy);
        plastic.clear();
#else
        shape.build(local,n,position,rot,half*crush);
#endif
    }
    void advance(Real dt,Real damping,Real spin){
        velocity=velocity*(1.-damping*dt);
#ifdef FRIED
        Real s=mag(velocity);
        Real cd=.5*1.205e-6*area*invMass;
        Real face=std::abs(dot(velocity,rot.y));
        velocity=velocity/(1.+cd*(face+.13*s)*dt);
        omega=omega/(1.+dt*(spin+cd*s*.722));
        assert(std::isfinite(s)&&s<18000.&&mag(omega)<10500.);
#else
        Real s=mag(velocity);
        if(s>3410.)velocity=velocity*(3410./s);
        omega=omega*(1.-spin*dt);
        Real a=mag(omega);
        if(a>480.)omega=omega*(480./a);
#endif
        position+=dt*velocity;
        q=(Q{omega*(.5*dt),1.}*q).normalize();
    }
    V speed(V r)const{return velocity+cross(omega,r);}
    void impulse(V j,V k){velocity+=j*invMass;omega+=ii*k;}
    void apply(V j,V r){impulse(j,cross(r,j));}
#ifdef FRIED
    Real incident(V r,V dir)const{
        V z=cross(r,dir);
        return (invMass+dot(z,ii*z))*scale;
    }
#endif
    M compliance(V r)const{
        M x=crossmat(r);
        return diagonal({invMass,invMass,invMass})+(x*(ii*x))*(-1.);
    }
    Real effective(V r,V n)const{
        V t=cross(r,n);return invMass+dot(t,ii*t);
    }
};
#endif
struct Spring {
    V p,rA,rB,n,along;
    int i=0,j=0;
    Real t=1,L=1,width=1,yield=1,modulus=20;
    Real fatigue=0,peak=0,work=0;
#ifdef FRIED
    Real scale=1,depth=0,begin=-1.,origin=0,limit=1.,spent=0,angle=0,shear=0;
#endif
    Q rest;
    bool alive=true,core=true;
#ifdef FRIED
    // Sudden loss of the final bridge releases a fraction of the edge
    // work as a small recoil. Solve the scalar kinetic energy change at
    // a single common point, with the original mass and inertia. Equal
    // opposite impulses preserve both angular and linear momentum.
    void unload(){
        if(!recoil)return;
        V C=.5*(a->position+x+b->position+y),r=C-a->position,s=C-b->position;
        V U=a->rot*along,N=a->rot*n,A=unit(cross(N,U));
        if(dot(A,b->position-a->position)<0.)A=-A;
        Real twist=dot(K,U);
        V dir=unit(A+N*((twist<0.?-.68:.68)*(.8+angle)));
        Real v=dot(b->speed(s)-a->speed(r),dir);
        Real inverse=a->incident(r,dir)+b->incident(s,dir);
        Real target=min(recoil*work,origin*origin*.78)*1.e6;
        Real release=(sqrt(v*v+2.*target*inverse)-fabs(v))/inverse;
        V j=dir*release;
        a->apply(-a->scale*j,r);
        b->apply(b->scale*j,s);
    }
#endif
    Real split=-1.;
    V J,K;
    Plate *a=nullptr,*b=nullptr;
    V x,y,v,w;
    Real soft=0;
    M angular;
    void read(std::istream& f,std::vector<Plate>& bodies){
        f>>i>>j>>p>>along>>n>>L>>t>>width>>yield>>modulus;
        a=&bodies[i];b=&bodies[j];
        rA=a->q.inv()*(p-a->position);rB=b->q.inv()*(p-b->position);
        n=a->q.inv()*unit(n);along=a->q.inv()*unit(along);
        rest=a->q.inv()*b->q;
    }
    void prepare(Real dt){
#if defined(COATED)
        x=a->rot*(a->F*rA);y=b->rot*(b->F*rB);
        Real damping=.000513;
#elif defined(CORE_WAX)
        x=a->rot*a->plastic.map(rA);y=b->rot*b->plastic.map(rB);
        Real damping=core?bendLag:.00181;
#else
        x=a->rot*rA;y=b->rot*rB;
#ifdef FRIED
        Real damping=ligamentDamping;
#else
        Real damping=.00072;
#endif
#endif
        Real k=1.e6*modulus*width*t/L;
#ifdef FRIED
        k*=scale;
#endif
        soft=1./(k*dt*(dt+damping));
        Real kb=k*t*t/12.,kt=kb*1.39,kr=k*width*width/12.;
        V e=a->rot*along,f=a->rot*n,g=cross(f,e);
        angular=(outer(e,e)*(1./kb)+outer(g,g)*(1./kt)+outer(f,f)*(1./kr))*(1./(dt*(dt+damping)));
        v=(b->position+y-a->position-x)/(dt+damping);
        Q rel=b->q*(a->q*rest).inv();
        w=rel.v*((rel.w<0?-2.:2.)/(dt+damping));
    }
    // Equivalent flexural stress in N/mm^2 at the two faces of a thin
    // ligament. Account for in-plane moment and transverse shear too.
    Real check(Real dt,Real temper){
        V U=a->rot*along,N=a->rot*n,S=cross(N,U);
        V T=J*(1.e-6/dt),R=K*(1.e-6/dt);
        Real tension=dot(T,S); // positive here if joint pushes bodies apart
        Real axial=max(-tension,.34*tension);
        Real mb=fabs(dot(R,U)),mt=dot(R,S),mz=fabs(dot(R,N));
#ifdef CORE_WAX
        // Equivalent diameter of the circular wax interface (width is
        // the side of a square of equal area). Compute tensile stress at
        // the most stretched fibre and reduce crack growth under pressure.
        Real bending=4.*sqrt(M_PI)*std::hypot(mb,mz)/width;
        Real normalLoad=max(bending-tension,cohesionLoss*(bending+tension));
#else
        Real normalLoad=axial+6*(mb/t+mz/width);
#endif
        Real tangential=sq(T)-tension*tension;
        Real edgeStress=sqrt(normalLoad*normalLoad+2.4*tangential+14*mt*mt/(t*t))/(width*t);
        Real ratio=edgeStress/(yield*temper);
#ifdef FRIED
        // Edge tractions measured by the coupled solve. The intact trial
        // stress is recovered before loading the fracture surface. Crush
        // compression alone is much less effective than a fold at the lip.
        ratio/=scale;
        Real k=1.-exp(-dt/processTime);
#elif defined(CORE_WAX)
        Real k=1.-exp(-dt/shearLag);
#else
        Real k=1.-exp(-dt/.00168);
#endif
        fatigue+=k*(ratio-fatigue);
        peak=max(peak,fatigue);
        work=L*.5/(modulus*width*t)*(sq(T)+12*(mb*mb+.7*mt*mt)/(t*t)+12*mz*mz/(width*width));
#ifdef FRIED
        if(temper>50.)return 0.;
        // Bilinear cohesive law. The area under the load / opening curve
        // fixes the fracture work per new surface. Preserve the maximum
        // opening during unloading. A narrow remaining web transmits
        // torque until the terminal strain, then is removed from the graph.
        Real extension=sqrt(max(1.e-16,work/(scale*scale)));
        Real stress=max(fatigue,.78*ratio);
        if(origin==0.&&stress>=1.){
            origin=extension/max(1.,ratio);
            Real cost=energyRate*(width*t)*sqrt(clamp(modulus/400.,.5,1.6));
            limit=clamp(cost/(origin*origin),1.064,14.);
            limit=1.+(limit-1.)*ductile;
            begin=0.;
        }
        if(origin>0.){
            begin+=dt;
            Real q=max(1.,extension/max(1.e-9,origin));
            depth=max(depth,q);
            Real d=clamp((depth-1.)/(limit-1.+1.e-9),0.,1.);
            spent=max(spent,origin*origin*limit*d);
            // Softer contacts allow a smaller moment before opening further.
            Real next=(1.-d)/depth;
            angle=6*mb/t/(normalLoad+1.e-9);shear=max(.0,tangential)/(sq(T)+1.e-9);
            scale=min(scale,max(.002,next));
            if(d>.9991||scale<=.0021){
                work=max(work,spent);
                return 2.;
            }
        }
        return 0.;
#else
        return fatigue;
#endif
    }
};
struct OldPoint { V spot,J;
#ifdef FRIED
    Real previousMass;
#endif
};
struct WarmStart {
    V normal;
    int tick=-2,count=0;
    OldPoint old[4];
    Real impact=-10.;
};
