#pragma once
#include "contact.h"
struct Neighbour{
    int i,j;
    V grad{};
};
// Positional, weakly compressible syrup. The compact density constraint
// handles hydrostatic pressure. Viscosity and wetting are separate from
// pressure and act even at the free surface after the seam opens.
struct Syrup{
    vector<Neighbour> pairs;
    vector<V> slope,delta;
    vector<F> C,L,lambda;
    F H,inv,coefficient,rest,h,d,visc,stick,dt;
    int begin,end;
    double rubbing=0.,clumps=0.,density=0.;
    void init(Options s){
        begin=s.count;end=s.count+s.juice;dt=s.dt;
        d=s.pitch;H=1.592f*d;inv=1.f/(H*H);
        h=H+.147f*d;
        coefficient=315.f/(64.f*float(M_PI))*cube(d/H)*.70710678f;
        rest=coefficient*(1.f+12.f*cube(1.f-d*d*inv)+6.f*cube(1.f-2.f*d*d*inv));
        visc=s.visc;stick=s.stick;
        slope.resize(end);delta.resize(end);
        C.resize(end);L.resize(end);lambda.resize(end);
        pairs.reserve(25*s.juice);
        printf("rest density %.4f h %.2f\n",rest,H);
    }
    void connect(Cells& grid,Point* p){
        pairs.clear();
        for(int i=begin;i<end;i++){
            L[i]=0.f;
            grid.near(p[i].x,[&](int j){
                V x=p[i].x-p[j].x;
                F r2=dot(x,x);
                if(r2>=h*h)return;
                pairs.push_back({i,j});
                if(r2>=H*H)return;
                F q=1.f-inv*r2,r=sqrtf(r2+1.e-17f);
                V relative=p[i].velocity-p[j].velocity;
                F shear=visc*.137f*q;
                V adhesion=(stick*dt*min(.321f,max(0.f,r/d-1.029f)))*x/r;
                V slow=relative*shear+adhesion;
                p[i].smooth-=slow;p[j].smooth+=slow;
                rubbing+=shear*dot(relative,relative);
                clumps+=dot(adhesion,adhesion);
            });
            grid.add(p,i);
        }
    }
    void solve(Point* p,F compliance,bool last){
        // Equal mass within the syrup. Neighbour sets, built at the
        // beginning of this small step, include a Verlet safety margin.
        for(int i=begin;i<end;i++){
            C[i]=coefficient-rest;lambda[i]=0.f;delta[i]=slope[i]=V{};
        }
        const F D=6.f*coefficient*inv;
        for(auto &pair:pairs){
            const int i=pair.i,j=pair.j;
            V x=p[i].x-p[j].x;
            F r2=dot(x,x);
            F w=max(0.f,1.f-inv*r2);
            F value=coefficient*w*w*w;
            C[i]+=value;C[j]+=value;
            V g=(-D*w*w)*x;
            pair.grad=g;
            slope[i]+=g;slope[j]-=g;
            F a=dot(g,g);lambda[i]+=a;lambda[j]+=a;
            if(r2<sq(.824f*d)){
                V split=(.27f*(.824f*d/sqrtf(r2+1.e-13f)-1.f))*x;
                delta[i]+=split;delta[j]-=split;
            }
        }
        for(int i=begin;i<end;i++){
            F den=lambda[i]+dot(slope[i],slope[i])+compliance;
            F b=max(-L[i],(C[i]-L[i]*compliance)/den);
            L[i]+=b;
            lambda[i]=b*(-.319f);
            if(last)density+=max(0.f,C[i]);
        }
        for(auto &pair:pairs){
            int i=pair.i,j=pair.j;
            V q=(lambda[i]+lambda[j])*pair.grad;
            delta[i]+=q;delta[j]-=q;
        }
        for(int i=begin;i<end;i++){
            V v=delta[i];F g2=dot(v,v);
            if(g2>sq(.169f*d))v*=.169f*d/sqrtf(g2);
            p[i].x+=v;
        }
    }
};
