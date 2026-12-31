#pragma once
// Narrow phase for thin convex polygonal flakes. A flake has a mid-plane
// polygon plus offsets in the current local thickness direction. Lengths
// are in millimetres, masses in grams and time in seconds.
#include <algorithm>
#include <array>
#include <cassert>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <vector>
using std::max;using std::min;
using Real=double;
struct V {
    Real x=0,y=0,z=0;
    V operator-()const{return {-x,-y,-z};}
    V operator+(V b)const{return {x+b.x,y+b.y,z+b.z};}
    V operator-(V b)const{return {x-b.x,y-b.y,z-b.z};}
    V operator*(Real s)const{return {x*s,y*s,z*s};}
    V operator/(Real s)const{return (*this)*(1/s);}
    V& operator+=(V b){x+=b.x;y+=b.y;z+=b.z;return *this;}
    V& operator-=(V b){x-=b.x;y-=b.y;z-=b.z;return *this;}
    Real operator[](int k)const{return k==0?x:(k==1?y:z);}
};
static V operator*(Real s,V p){return p*s;}
static Real dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}
static V cross(V a,V b){return {a.y*b.z-b.y*a.z,a.z*b.x-b.z*a.x,a.x*b.y-b.x*a.y};}
static V mult(V a,V b){return {a.x*b.x,a.y*b.y,a.z*b.z};}
static Real sq(V p){return dot(p,p);}
static Real mag(V p){return sqrt(sq(p));}
static V unit(V p){return p/sqrt(max(1.e-33,sq(p)));}
static V nearOrtho(V n){return unit(fabs(n.z)>.7?V{0,n.z,-n.y}:V{-n.y,n.x,0});}
static Real clamp(Real s,Real lo,Real hi){return min(hi,max(lo,s));}
static V vmin(V a,V b){return {min(a.x,b.x),min(a.y,b.y),min(a.z,b.z)};}
static V vmax(V a,V b){return {max(a.x,b.x),max(a.y,b.y),max(a.z,b.z)};}
static V positive(V p){return {fabs(p.x),fabs(p.y),fabs(p.z)};}
struct Q {
    V v;Real w=1;
    V operator*(V p)const{return p+2*cross(v,cross(v,p)+w*p);}
    Q operator*(Q b)const{return {w*b.v+b.w*v+cross(v,b.v),w*b.w-dot(v,b.v)};}
    Q inv()const{return {-v,w};}
    Q normalize()const{Real s=1./sqrt(sq(v)+w*w);return {v*s,w*s};}
};
struct M {
    V x,y,z;
    V operator*(V p)const{return p.x*x+p.y*y+p.z*z;}
    V tr(V p)const{return {dot(p,x),dot(p,y),dot(p,z)};}
    M operator+(M a)const{return {x+a.x,y+a.y,z+a.z};}
    M operator*(Real s)const{return {x*s,y*s,z*s};}
    M operator*(M a)const{return {(*this)*a.x,(*this)*a.y,(*this)*a.z};}
    M inverseSym()const{
        V a=cross(y,z),b=cross(z,x),c=cross(x,y);
        Real s=1./max(1.e-20,dot(a,x));
        return {s*a,s*b,s*c};
    }
};
static M outer(V a,V b){return {a*b.x,a*b.y,a*b.z};}
static M diagonal(V d){return {{d.x,0,0},{0,d.y,0},{0,0,d.z}};}
static M crossmat(V v){return {{0,v.z,-v.y},{-v.z,0,v.x},{v.y,-v.x,0}};}
static M rotation(Q q){return {q*V{1,0,0},q*V{0,1,0},q*V{0,0,1}};}
static std::istream& operator>>(std::istream& f,V& p){return f>>p.x>>p.y>>p.z;}
struct Convex {
    static constexpr int capacity=28;
    int count=0;
    V p[capacity],edge[capacity],side[capacity],mid,axis;
    V lo,hi;
    Real h=0,r=0;
    int next(int i)const{return i+1==count?0:i+1;}
    // The vertices follow positive winding in X,Z. Exterior normals
    // point to the right of each boundary edge.
    void build(const V* local,int n,V center,M m,Real half){
        count=n;mid=center;axis=m.y;h=half;
        V plus={-1.e9,-1.e9,-1.e9},minus=-plus;
        for(int i=0;i<n;i++){
            p[i]=center+m*local[i];
            plus=vmax(plus,p[i]);minus=vmin(minus,p[i]);
        }
        V margin=positive(axis)*h;
        lo=minus-margin;hi=plus+margin;
        for(int i=0;i<n;i++){
            edge[i]=unit(p[next(i)]-p[i]);
            side[i]=cross(axis,edge[i]);
        }
    }
    // A face can be top (-1), bottom (-2) or one of the numbered sides.
    int face(V n)const{
        Real d=dot(n,axis);int best=d<0?-2:-1;
        d=fabs(d);
        for(int i=0;i<count;i++){
            Real xi=dot(n,side[i]);if(xi>d){d=xi;best=i;}
        }
        return best;
    }
    V normal(int f)const{return f<0?(f==-1?axis:-axis):side[f];}
    V origin(int f)const{return f<0?mid+normal(f)*h:p[f];}
    int vertices(int f,V* a)const{
        if(f>=0){
            int j=next(f);
            V b=axis*h;
            a[0]=p[f]+b;a[1]=p[j]+b;a[2]=p[j]-b;a[3]=p[f]-b;return 4;
        }
        V b=normal(f)*h;
        for(int i=0;i<count;i++)a[i]=p[i]+b;
        return count;
    }
    int boundaries(int f,V* n,V* o)const{
        if(f>=0){
            n[0]=axis;n[1]=-axis;
            n[2]=edge[f];n[3]=-edge[f];
            o[0]=mid+axis*h;o[1]=mid-axis*h;o[2]=p[next(f)];o[3]=p[f];return 4;
        }
        for(int i=0;i<count;i++){n[i]=side[i];o[i]=p[i];}
        return count;
    }
    Real low(V n)const{
        Real v=dot(n,p[0]);
        for(int i=1;i<count;i++)v=min(v,dot(n,p[i]));
        return v-h*fabs(dot(n,axis));
    }
};
struct Hit {V p;Real d;}; // d is signed clearance, negative for overlaps
struct Patch {V axis;Hit hit[60];int size=0;
    void add(V p,Real d){hit[size++]={p,d};}
    // Retain the deepest point and the largest footprint for the solver.
    void reduce(){
        if(size<2)return;
        auto take=[&](int at,auto metric,Real minimum){
            int j=at;Real hi=minimum;
            for(int i=at;i<size;i++){
                Real score=metric(hit[i]);
                if(score>hi){hi=score;j=i;}
            }
            if(hi<=minimum){size=at;return;}
            std::swap(hit[at],hit[j]);
        };
        take(0,[](Hit h){return -h.d;},-1.e6);
        V p=hit[0].p;
        take(1,[&](Hit h){return sq(h.p-p);},.042);
        if(size<3)return;
        V q=hit[1].p;
        V k=unit(cross(q-p,axis));
        take(2,[&](Hit h){return fabs(dot(k,h.p-p));},.106);
        if(size<4)return;
        V r=hit[2].p;
        take(3,[&](Hit h){return min({sq(h.p-p),sq(h.p-q),sq(h.p-r)});},.271);
        size=min(size,4);
    }
};
static int clip(const V* a,int count,V* b,V n,V origin){
    int k=0;
    if(count==0)return k;
    V prev=a[count-1];Real x=dot(prev-origin,n);
    for(int i=0;i<count;i++){
        Real y=dot(a[i]-origin,n);
        if((x<0)!=(y<0))b[k++]=prev+(a[i]-prev)*(x/(x-y));
        if(y<=0)b[k++]=a[i];
        prev=a[i];x=y;
    }
    return k;
}
// Closest points between two finite edge segments. Degenerate parallel
// pairs are handled by the adjacent face tests.
static V nearest(V a,V b,V u,V v){
    V r=a-b;
    Real s=dot(u,u),t=dot(v,v),d=dot(u,v),e=dot(u,r),f=dot(v,r);
    Real y=clamp((s*f-d*e)/max(1.e-19,s*t-d*d),0.,1.);
    Real x=clamp((d*y-e)/s,0.,1.);
    y=clamp((d*x+f)/t,0.,1.);
    return .5*(a+u*x+b+v*y);
}
struct Separation {
    Real distance=-1.e9;
    int ref=0,index=0;
    V n,anchor;
    bool faces(const Convex& a,const Convex& b,int source,Real epsilon){
        Real c=dot(b.mid-a.mid,a.axis);
        int f=c<0?-2:-1;
        V dir=a.normal(f);
        Real d=b.low(dir)-dot(dir,a.mid)-a.h;
        if(d>epsilon)return false;
        if(d>distance){distance=d;ref=source;n=dir;index=f;}
        for(int i=0;i<a.count;i++){
            V u=a.side[i];
            d=b.low(u)-dot(u,a.p[i]);
            if(d>epsilon)return false;
            if(d>distance+.0007){distance=d;ref=source;n=u;index=i;}
        }
        return true;
    }
    bool edges(const Convex& a,const Convex& b,Real epsilon){
        // Minkowski boundary test. A direction is a valid separating
        // axis only if it belongs to both of the edge normal cones.
        for(int i=0;i<2*a.count;i++){
            bool sideA=i>=a.count;
            int k=sideA?i-a.count:i;
            V u=sideA?a.axis:a.edge[k];
            V l=sideA?a.edge[k?k-1:a.count-1]:a.axis;
            for(int j=0;j<2*b.count;j++){
                bool sideB=j>=b.count;if(sideA&&sideB&&i>a.count&&j>b.count)continue;
                int w=sideB?j-b.count:j;
                V v=sideB?b.axis:b.edge[w];
                V c=cross(u,v);
                Real ca=dot(c,a.side[k]),cb=dot(c,b.side[w]);
                if(ca*cb>=0.)continue;
                if(ca<0.)c=-c;
                if(sideA&&(dot(c,l)<-1.e-7||dot(c,a.edge[k])>1.e-7))continue;
                if(sideB&&(dot(c,b.edge[w?w-1:b.count-1])>1.e-7||dot(c,b.edge[w])<-1.e-7))continue;
                Real norm=sq(c);
                if(norm<1.e-11)continue;
                c=c/sqrt(norm);
                V A=a.p[k]+a.axis*((sideA||dot(c,a.axis)<0)?-a.h:a.h);
                V B=b.p[w]+b.axis*((sideB||dot(c,b.axis)>0)?-b.h:b.h);
                Real d=dot(c,B-A);
                if(d>epsilon)return false;
                if(d>distance+.003){
                    V U=sideA?a.axis*(2*a.h):a.p[a.next(k)]-a.p[k];
                    V W=sideB?b.axis*(2*b.h):b.p[b.next(w)]-b.p[w];
                    distance=d;ref=2;n=c;anchor=nearest(A,B,U,W);
                }
            }
        }
        return true;
    }
};
static bool manifold(const Convex& a,const Convex& b,Real epsilon,Patch& h){
    Separation s;
    if(!s.faces(a,b,0,epsilon)||!s.faces(b,a,1,epsilon))return false;
    if(!s.edges(a,b,epsilon))return false;
    h.axis=s.ref==1?-s.n:s.n;
    if(s.ref==2){h.add(s.anchor,s.distance);return true;}
    const Convex &ref=s.ref?b:a,&incident=s.ref?a:b;
    V p[64],q[64],normal[Convex::capacity],origin[Convex::capacity];
    int m=incident.vertices(incident.face(-s.n),p);
    int count=ref.boundaries(s.index,normal,origin);
    V *c=p,*t=q;
    for(int j=0;j<count&&m;j++){m=clip(c,m,t,normal[j],origin[j]);std::swap(c,t);}
    V plane=ref.origin(s.index);
    for(int j=0;j<m;j++){
        Real d=dot(s.n,c[j]-plane);
        if(d<epsilon)h.add(c[j]-.5*s.n*d,d);
    }
    h.reduce();
    return h.size>0;
}
