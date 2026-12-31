#pragma once
#include "geometry.h"
// An elasto-plastic rod consists of circular cake sections. Their contact
// moments drive a permanent deviatoric stretch in the local axial/radial
// frame. The determinant of each plastic update is constrained to unity.
struct Wax {
    Real xx=1,yy=1,zz=1,xz=0;
    Real a=0,b=0,c=0,d=0;
    Real spent=0,work=0;
    V map(V p)const{return {xx*p.x+xz*p.z,yy*p.y,xz*p.x+zz*p.z};}
    void clear(){a=b=c=d=0.;}
    void add(V point,V force){
        // Compression-positive symmetric part of the virial.
        a-=point.x*force.x;b-=point.y*force.y;c-=point.z*force.z;
        d-=.5*(point.x*force.z+point.z*force.x);
    }
    void flow(Real dt,Real volume,Real yield,Real viscosity){
        Real scale=1.e-6/(dt*volume);
        a*=scale;b*=scale;c*=scale;d*=scale;
        Real mean=(a+b+c)/3.;
        a-=mean;b-=mean;c-=mean;
        Real vm=sqrt(1.5*(a*a+b*b+c*c+2*d*d));
        Real limit=yield*(1.+.231*spent);
        if(vm<limit)return;
        Real inc=dt*min(23.,viscosity*(vm/limit-1.));
        Real tau=-1.5*inc/vm;
        Real A=xx+tau*(a*xx+d*xz);
        Real B=yy*(1.+tau*b);
        Real C=zz+tau*(c*zz+d*xz);
        Real D=xz+tau*.5*(d*(zz+xx)+(c+a)*xz);
        // Polar stretch of the planar update, bounded while compression
        // is below the resolution of the radial contact stencil.
        Real mid=.5*(A+C),e=.5*(A-C),radius=sqrt(e*e+D*D);
        Real high=mid+radius,low=mid-radius;
        Real n=1./cbrt(max(.001,high*low*B));
        high*=n;low*=n;B*=n;
        B=clamp(B,.17,1.74);
        Real preferred=high;
        high=clamp(preferred,max(.426,sqrt(1./B)),min(2.845,1./(.168*B)));
        low=1./(high*B);
        Real p=.5*(high+low),q=.5*(high-low)/max(radius,1.e-9);
        xx=p+q*e;zz=p-q*e;xz=D*q;yy=B;
        spent+=inc;work+=vm*volume*inc;
    }
};
