#pragma once
#include "beam-ldl.h"
namespace beam {
// Geometrically exact kinematics of each section with small material
// strains. R is a rotation *from* the manufactured shape, so even a
// highly curved rest shape is initially stress-free.
struct Section{
    V ref,x,tangent;
    Mat R;
    double mass,inertia;
    Twist velocity,acc;
    V start;
    Mat orig;
    void base(){start=x;orig=R;}
    Twist increment()const{
        const Mat q=R.times(orig.T());
        return {x-start,V{q.v.z-q.w.y,q.w.x-q.u.z,q.u.y-q.v.x}*.5};
    }
    void move(Twist a){
        x+=a.v;R=spin(R,a.r);
    }
};
struct Fiber {
    V rest,shift,up;
    double axial,shear,torsion,soft,hard;
    V oldStrain,oldBend;
    double torque,bending,tension;
    void assemble(Section &x,Section &y,Twist &fx,Twist &fy,
                  Block &a,Block &b,Block &c,double drag,double &stored,double &loss,bool commit){
        // log(Ry Rx^T) and its symmetric, midpoint-trivialized Jacobian.
        const Mat r=y.R.times(x.R.T());
        const double w=.5*root(max(1.e-15,1.+r.u.x+r.v.y+r.w.z));
        const V h=V{r.v.z-r.w.y,r.w.x-r.u.z,r.u.y-r.v.x}/(4.*w);
        const double s=h.norm2(),p=1.+s*(1./6.+s*(.075+s*(5./112.)));
        const V phi=h*(2.*p);
        const Mat P=I(p)-outer(h,h).scaled(1./6.+s*(.075+s*(5./112.)));
        const Mat L=skew(h).scaled(.5/(1.+w));
        const Mat mid=spin(x.R,h*(2./(1.+w)));
        const V U=x.R.apply(shift),W=y.R.apply(shift);
        const V delta=y.x-x.x+W-U,ref=mid.apply(rest);
        const V axis=ref.unit(),z=mid.apply(up),lateral=z.cross(axis);
        const V strain=delta-ref;
        const Mat K=I(shear)+outer(axis,axis).scaled(axial-shear);
        const Mat H=outer(axis,axis).scaled(torsion)+outer(lateral,lateral).scaled(soft)+outer(z,z).scaled(hard);
        const V f=K.apply(strain),m=H.apply(phi);
        stored+=.5*(strain.dot(f)+phi.dot(m));
        torque=m.dot(axis);bending=(m-axis*torque).norm();tension=f.dot(axis);
        V force=f,moment=m;
        if(drag>0.){
            V ds=strain-mid.apply(oldStrain),dp=phi-mid.apply(oldBend);
            V df=K.apply(ds)*drag,dm=H.apply(dp)*drag;
            force+=df;moment+=dm;
            loss+=df.dot(ds)+dm.dot(dp);
        }
        if(commit){oldStrain=mid.reverse(strain);oldBend=mid.reverse(phi);}
        const Mat D=skew(delta);
        const J X={I(-1.),D.times(I(.5)+L)+skew(U)};
        const J Y={I(1.),D.times(I(.5)-L)-skew(W)};
        const V couple=P.apply(moment);
        fx-=X.reverse(force);fy-=Y.reverse(force);fx.r+=couple;fy.r-=couple;
        const Mat bend=P.times(H).times(P).scaled(1.+drag);
        const Mat stretch=K.scaled(1.+drag);
        const J kx=X.times(stretch),ky=Y.times(stretch);
        a+=X.gram(kx);a.d+=bend;c+=Y.gram(ky);c.d+=bend;
        b=Y.gram(kx);b.d=b.d-bend;
    }
};
}
