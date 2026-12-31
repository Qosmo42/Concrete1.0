#pragma once
#define ACCELERATE_NEW_LAPACK
#include <Accelerate/Accelerate.h>
#include <numeric>
#include "mechanics.h"
// Within one connected shell the adhesive interfaces are stiff enough
// that local velocity projections can damp a crack before it reaches the
// rim. Condense all surviving joints analytically. The small dense blocks
// operate only during baking, and split whenever the topology changes.
using std::vector;
struct Island {
    vector<int> indices,links;
    vector<Real> H,z,b;
    int n=0;
    void reset(){indices.clear();links.clear();}
    static V get(const Real* x){return {x[0],x[1],x[2]};}
    static void put(Real* x,V v){x[0]=v.x;x[1]=v.y;x[2]=v.z;}
    static void add(Real* x,V v){x[0]+=v.x;x[1]+=v.y;x[2]+=v.z;}
    void plus(int i,int j,M m){
        // Matrix stored by columns throughout, only lower triangle factored.
        Real* x=H.data()+n*j+i;
        add(x,m.x);add(x+n,m.y);add(x+2*n,m.z);
    }
    void init(int count){
        n=6*count;
        H.assign(n*n,0);
        b.resize(n);z.resize(n);
    }
    void mass(int i,Plate& p){
        Real m=1./p.invMass;
        H[(i+0)*(n+1)]=H[(i+1)*(n+1)]=H[(i+2)*(n+1)]=m;
        M J=p.ii.inverseSym();
        plus(i+3,i+3,J);
        put(b.data()+i,m*p.velocity);
        put(b.data()+i+3,J*p.omega);
    }
    void spring(int i,int j,Spring& a){
        // G = [-I, skew(r_a), I, -skew(r_b) ; 0, -I, 0, I]
        // A = M + G^T C G ; b = M v_free - G^T C bias
        Real k=1./a.soft;
        M P=crossmat(a.x),Q=crossmat(a.y);
        M R=a.angular.inverseSym();
        M K=diagonal({k,k,k});
        plus(i,i,K);plus(j,j,K);
        plus(j,i,K*(-1));plus(i,j,K*(-1));
        M KP=P*k,KQ=Q*k;
        plus(i+3,i,KP);plus(i,i+3,KP*(-1));
        plus(j+3,i,KQ*(-1));plus(i,j+3,KQ);
        plus(i+3,j,KP*(-1));plus(j,i+3,KP);
        plus(j+3,j,KQ);plus(j,j+3,KQ*(-1));
        plus(i+3,i+3,R+(P*KP)*(-1));
        plus(j+3,j+3,R+(Q*KQ)*(-1));
        plus(i+3,j+3,(P*KQ)+R*(-1));
        plus(j+3,i+3,(Q*KP)+R*(-1));
        V T=k*a.v,W=R*a.w;
        add(b.data()+i,T);add(b.data()+i+3,cross(a.x,T)+W);
        add(b.data()+j,-T);add(b.data()+j+3,-cross(a.y,T)-W);
    }
    void factor(){
        if(!n)return;
        __LAPACK_int size=n,ok=0;
        char lower='L';
        Real *a=H.data();
        dpotrf_(&lower,&size,a,&size,&ok);
        assert(ok==0);
        dpotri_(&lower,&size,a,&size,&ok);
        assert(ok==0);
        for(int j=0;j<n;j++)for(int i=0;i<j;i++)a[j*n+i]=a[i*n+j];
        cblas_dsymv(CblasColMajor,CblasLower,n,1.,a,n,b.data(),1,0.,z.data(),1);
    }
    inline void kick(int i,V T,V R){
        Real* __restrict__ dst=z.data();
        const Real* __restrict__ p=H.data()+n*i;
        const Real *q=p+n,*r=q+n,*s=r+n,*t=s+n,*u=t+n;
        for(int j=0;j<n;j++){
            dst[j]+=(p[j]*T.x+q[j]*T.y+r[j]*T.z)+(s[j]*R.x+t[j]*R.y+u[j]*R.z);
        }
    }
    // Velocity observed at body i under a wrench applied to body j.
    V response(int i,V ri,int j,V rj,V impulse)const{
        V k=cross(rj,impulse);
        const Real* p=H.data()+n*j+i;
        auto row=[&](int offset){
            return get(p+offset)*impulse.x+get(p+offset+n)*impulse.y+get(p+offset+2*n)*impulse.z
                +get(p+offset+3*n)*k.x+get(p+offset+4*n)*k.y+get(p+offset+5*n)*k.z;
        };
        return row(0)+cross(row(3),ri);
    }
};
struct Member {
    Island *group=nullptr;
    int id=0;
    Plate* piece=nullptr;
    V speed(V r)const{
        if(!group)return piece->speed(r);
        auto z=group->z.data()+id;
        return Island::get(z)+cross(Island::get(z+3),r);
    }
    void add(V J,V r)const{
        if(!piece->invMass)return;
        if(group)group->kick(id,J,cross(r,J));
        else piece->apply(J,r);
    }
    V acceleration(V r,V n)const{
        if(!group)return n*piece->invMass+cross(piece->ii*cross(r,n),r);
        return group->response(id,r,id,r,n);
    }
    void unpack()const{
        if(group){
            piece->velocity=Island::get(group->z.data()+id);
            piece->omega=Island::get(group->z.data()+id+3);
        }
    }
};
struct SheetSystem {
    vector<Island> data;
    vector<int> root;
    vector<Member> bodies;
    int find(int i){while(root[i]!=i){root[i]=root[root[i]];i=root[i];}return i;}
    void prepare(vector<Plate>& plate,vector<Spring>& bonds,const vector<int>& live){
        int n=(int)plate.size();
        data.resize(n);bodies.resize(n);root.resize(n);std::iota(root.begin(),root.end(),0);
        for(int i=0;i<n;i++)data[i].reset();
        for(int k:live){
            auto& a=bonds[k];
            int x=find(a.i),y=find(a.j);
            if(x!=y)root[max(x,y)]=min(x,y);
        }
        for(int i=0;i<n;i++){
            Island& a=data[find(i)];
            bodies[i]={&a,int(a.indices.size())*6,&plate[i]};
            a.indices.push_back(i);
        }
        for(int k:live)data[root[bonds[k].i]].links.push_back(k);
        for(auto& a:data){
            int z=(int)a.indices.size();
            if(!z)continue;
            if(z==1){bodies[a.indices[0]].group=nullptr;continue;}
            a.init(z);
            for(int i:a.indices)a.mass(bodies[i].id,plate[i]);
            for(int k:a.links){
                auto& bond=bonds[k];a.spring(bodies[bond.i].id,bodies[bond.j].id,bond);
            }
            a.factor();
        }
    }
    void write(vector<Spring>& bonds,const vector<int>& live){
        for(auto& p:bodies)p.unpack();
        for(int k:live){
            auto& a=bonds[k];
            a.J=(a.a->speed(a.x)-a.b->speed(a.y)-a.v)/a.soft;
            a.K=a.angular.inverseSym()*(a.a->omega-a.b->omega-a.w);
        }
    }
};
struct PlateContact {
    V da,db,n,lambda,friction,fn;
    const Member *a,*b;
    Real mass,tangent,speed,limit,regular,mu,bias;
    void prepare(const Member& A,const Member& B,Hit hit,V normal,Real dt,Real frictionValue,Real softness,V saved,bool tool,bool close=false){
        a=&A;b=&B;n=normal;mu=frictionValue;
        da=hit.p-a->piece->position;db=hit.p-b->piece->position;
        auto apply=[&](V h){
            V r=a->acceleration(da,h)+b->acceleration(db,h);
            if(a->group&&a->group==b->group){
                r-=a->group->response(a->id,da,b->id,db,h);
                r-=a->group->response(b->id,db,a->id,da,h);
            }
            return r;
        };
        fn=apply(n);
#ifdef FRIED
        // A small weak flake needs more local normal flexibility than a
        // contact over the middle of an intact curved strip.
        static const Real response=parameter("FLEX",.00127);
        regular=softness+response*max(.0,dot(fn,n));
#else
        regular=softness;
#endif
        mass=1./(max(.000001,dot(fn,n))+regular);
        V w=nearOrtho(n),z=cross(n,w);
#if defined(FRIED) || defined(CORE_WAX)
        tangent=.862/max(.0001,dot(w,apply(w))+dot(z,apply(z)));
#else
        tangent=1.61/max(.0001,dot(w,apply(w))+dot(z,apply(z)));
#endif
#if defined(FRIED) || defined(CORE_WAX)
        // Free velocity after the implicit spring update is only a trial:
        // it contains the current preload released without any supports.
        // Measure the incident velocity on the two actual material points.
        speed=dot(B.piece->speed(db)-A.piece->speed(da),n);
#else
        speed=dot(b->speed(db)-a->speed(da),n);
#endif
#ifdef FRIED
        // A fresh porous lip dissipates most of an impact internally.
        // Allow short, local indentation and an implicit damped return.
        Real e=tool?.182:.109;
        bias=hit.d<0?max(-127.,min(.0,hit.d+.002)*.166/dt):hit.d/dt;
#elif defined(COATED)
        Real e=tool?.132:.094;
        bias=hit.d<0?max(-463.,min(.0,hit.d+.001)*.392/dt):hit.d/dt;
#elif defined(CORE_WAX)
        Real e=tool?.179:.118;
        bias=hit.d<0?max(-174.,min(.0,hit.d+.002)*.218/dt):hit.d/dt;
#else
        Real e=tool?.211:.142;
        bias=hit.d<0?max(-111.,min(.0,hit.d+.002)*.201/dt):hit.d/dt;
#endif
#if defined(FRIED) || defined(CORE_WAX)
        if(!close&&speed<-67.&&hit.d<min(.032,-.34*dt*speed))bias=min(bias,speed*e);
#else
        if(speed<-89.&&hit.d<.032)bias=min(bias,speed*e);
#endif
#if defined(FRIED) || defined(CORE_WAX)
        limit=max(.0,dot(saved,n)*.81);
        friction=.716*(saved-n*dot(saved,n));
        Real fm=mag(friction);
        if(fm>limit*mu)friction=friction*(mu*limit/fm);
#else
        limit=max(.0,dot(saved,n)*.896);
        friction=.854*(saved-n*dot(saved,n));
#endif
        lambda=limit*n+friction;
    }
    void start(){a->add(-lambda,da);b->add(lambda,db);}
    void solve(){
        V vel=b->speed(db)-a->speed(da);
        Real wn=dot(vel,n);
#ifdef FRIED
        Real d=max(-limit,-.819*(wn+bias+regular*limit)*mass);
#else
        Real d=max(-limit,-(wn+bias+regular*limit)*mass);
#endif
        if(!d&&!limit)return;
        limit+=d;
        V delta=vel+fn*d;
        V f=friction-tangent*(delta-n*dot(n,delta));
        Real hi=mu*limit,mag2=sq(f);
        if(mag2>hi*hi)f=f*(hi/sqrt(mag2));
        V j=d*n+(f-friction);
        friction=f;lambda=limit*n+f;
        a->add(-j,da);b->add(j,db);
    }
};
