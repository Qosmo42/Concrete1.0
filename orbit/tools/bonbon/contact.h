#pragma once
#include "foam.h"

// The set of buckets is rebuilt in the current bounding box. Broad phase
// for syrup, syrup against the film, and the two sides of the torn skin.
struct Cells {
    int x=0,z=0,layer=0,size=0;
    V lo{};
    F h=0.f,inv=0.f;
    vector<int> start,next;
    inline int ix(F p,int k)const{return int((p-lo[k])*inv);}
    inline int offset(int a,int b,int c)const{return a+c*x+b*layer;}
    inline int slot(V p)const{return offset(ix(p[0],0),ix(p[1],1),ix(p[2],2));}
    void init(const Point* p,int count,F width){
        lo=p->x;V hi=lo;
        h=width;inv=1.f/width;
        for(int j=0;j<count;j++)for(int a=0;a<3;a++){
            lo[a]=min(lo[a],p[j].x[a]);hi[a]=max(hi[a],p[j].x[a]);
        }
        lo-=h*1.83f;
        x=ix(hi[0],0)+3;z=ix(hi[2],2)+3;
        int y=ix(hi[1],1)+3;
        if(x>600||y>600||z>600){fprintf(stderr,"Escaped boundary %d %d %d\n",x,y,z);exit(2);}
        layer=x*z;size=layer*y;
        start.assign(size,-1);next.resize(count);
    }
    void add(const Point* p,int id){
        int t=slot(p[id].x);
        next[id]=start[t];start[t]=id;
    }
    template<class Func> inline void near(V p,const Func& f)const{
        int id=slot(p);
        for(int i=id-layer;i<=id+layer;i+=layer)for(int j=i-x;j<=i+x;j+=x)for(int k=j-1;k<=j+1;k++)
            for(int l=start[k];l>=0;l=next[l])f(l);
    }
    template<class Func> inline void box(V p,V q,V r,F d,const Func& f)const{
        int a[3],b[3];
        for(int i=0;i<3;i++){
            a[i]=ix(min(p[i],min(q[i],r[i]))-d,i);
            b[i]=ix(max(p[i],max(q[i],r[i]))+d,i);
        }
        for(int y=a[1];y<=b[1];y++)for(int z=a[2];z<=b[2];z++){
            int at=y*layer+z*x;
            for(int x=a[0];x<=b[0];x++)for(int k=start[at+x];k>=0;k=next[k])f(k);
        }
    }
};
struct Contact {
    int i,a,b,c;
    F u,v,w,d,mu,L=0.f;
    V n{},stick{};
    V gap(const Point* p)const{return p[i].x-u*p[a].x-v*p[b].x-w*p[c].x;}
    inline void step(Point* p,bool slip){
        V s=gap(p);F size=d-dot(s,n);
        if(size<=0.f&&L==0.f)return;
        F inv=1.f/(p[i].w+u*u*p[a].w+v*v*p[b].w+w*w*p[c].w);
        F dl=max(-L,.923f*size*inv);
        V diff=dl*n;
        L+=dl;
        if(slip){
            V move=s-(p[i].old-u*p[a].old-v*p[b].old-w*p[c].old);
            V trial=stick-(move-n*dot(n,move))*inv;
            F reach=dot(trial,trial),limit=mu*L;
            if(reach>limit*limit)trial*=limit/sqrtf(reach);
            diff+=trial-stick;
            stick=trial;
        }
        p[i].x+=p[i].w*diff;p[a].x-=u*p[a].w*diff;
        p[b].x-=v*p[b].w*diff;p[c].x-=w*p[c].w*diff;
    }
};
// Return the closest point's last two barycentric coordinates.
static inline void coordinates(V P,V e,V f,F a,F b,F c,F& v,F& w){
    F d=dot(P,e),h=dot(P,f);
    v=w=0.f;
    if(d<=0&&h<=0)return;
    F l=d-a,g=h-b;
    if(l>=0&&g<=l){v=1.f;return;}
    F vc=d*g-l*h;
    if(vc<=0.f&&d>=0.f&&l<=0.f){v=d/max(a,1.e-14f);return;}
    F y=d-b,z=h-c;
    if(z>=0.f&&y<=z){w=1.f;return;}
    F vb=y*h-d*z;
    if(vb<=0.f&&h>=0.f&&z<=0.f){w=h/max(c,1.e-14f);return;}
    F va=l*z-y*g;
    if(va<=0.f&&g>=l&&y>=z){w=(g-l)/max(1.e-14f,(g-l)+(y-z));v=1.f-w;return;}
    F inv=1.f/max(1.e-14f,va+vb+vc);
    v=vb*inv;w=vc*inv;
}
inline void findFaces(const Cells& grid,const vector<Tri>& tri,const Point* p,Options conf,bool open,vector<Contact>& contacts){
    contacts.clear();
    F sr=conf.pitch*conf.margin,pad=.23f*conf.pitch,reach=sr+pad;
    F skin=min(.531f,.21f*conf.pitch);
    for(auto t:tri){
        auto [a,b,c,side]=t;
        if(side>1&&!open)continue;
        V r=p[a].x,s=p[b].x,q=p[c].x,e=s-r,f=q-r;
        F l=dot(e,e),m=dot(e,f),o=dot(f,f);
        V normal=unit(cross(e,f));
        grid.box(r,s,q,reach,[&](int i){
            auto& z=p[i];
            if(!z.fluid&&(i==a||i==b||i==c))return;
            V x=z.x-r;
            F target=z.fluid?sr:skin;
            if(abs(dot(x,normal))>target+pad)return;
            F v,w;
            coordinates(x,e,f,l,m,o,v,w);
            V delta=x-v*e-w*f;
            F d=dot(delta,delta);
            if(d>sq(target+pad))return;
            F u=1.f-v-w;
            if(!z.fluid){
                V initial=z.initial-u*p[a].initial-v*p[b].initial-w*p[c].initial;
                if(dot(initial,initial)<6.37f)return;
            }
            V previous=z.old-u*p[a].old-v*p[b].old-w*p[c].old;
            V n=d>1.e-15f?delta/sqrtf(d):normal;
            if(dot(previous,n)<-.0001f)n=-n;
            contacts.push_back({i,a,b,c,u,v,w,target,z.fluid?.237f:.312f,0.f,n,{}});
        });
    }
}
