#pragma once
#include "solid-math.h"
// Six components at a section: displacement and spatial rotation.
// This module is independent of the rod constitutive law.
namespace beam {
using namespace solid;
inline Mat operator+(Mat a,Mat b){a+=b;return a;}
inline Mat operator-(Mat a,Mat b){return {a.u-b.u,a.v-b.v,a.w-b.w};}
inline Mat outer(V x,V y){return {x*y.x,x*y.y,x*y.z};}
inline Mat skew(V x){return {{0,x.z,-x.y},{-x.z,0,x.x},{x.y,-x.x,0}};}
inline Mat spin(Mat R,V q){
    // Second-order retraction on SO(3), followed by round-off correction.
    const double s=1./(1.+.25*q.norm2());
    auto f=[&](V a){V b=q.cross(a);return a+(b+q.cross(b)*.5)*s;};
    V u=f(R.u).unit(),w=u.cross(f(R.v)).unit();
    return {u,w.cross(u),w};
}
struct Twist{
    V v,r;
    inline void operator+=(Twist a){v+=a.v;r+=a.r;}
    inline void operator-=(Twist a){v-=a.v;r-=a.r;}
    inline Twist operator-(Twist a)const{return {v-a.v,r-a.r};}
    inline Twist operator+(Twist a)const{return {v+a.v,r+a.r};}
    inline Twist operator*(double s)const{return {v*s,r*s};}
    inline double dot(Twist a)const{return v.dot(a.v)+r.dot(a.r);}
};
struct Block {
    Mat a,b,c,d;
    inline Block trans()const{return {a.T(),c.T(),b.T(),d.T()};}
    inline void operator+=(const Block &k){a+=k.a;b+=k.b;c+=k.c;d+=k.d;}
    inline void operator-=(const Block &k){a=a-k.a;b=b-k.b;c=c-k.c;d=d-k.d;}
    inline Twist apply(Twist x)const{return {a.apply(x.v)+b.apply(x.r),c.apply(x.v)+d.apply(x.r)};}
    inline Block product(const Block &k)const{
        return {a.times(k.a)+b.times(k.c),a.times(k.b)+b.times(k.d),
                c.times(k.a)+d.times(k.c),c.times(k.b)+d.times(k.d)};
    }
    inline Block inverse()const{
        const Mat A=a.invert(),B=A.times(b),D=(d-b.T().times(B)).invert(),F=B.times(D);
        return {A+F.times(B.T()),F.scaled(-1.),F.T().scaled(-1.),D};
    }
};
struct J {
    Mat v,r;
    inline J times(Mat k)const{return {k.times(v),k.times(r)};}
    inline Twist reverse(V x)const{return {v.reverse(x),r.reverse(x)};}
    inline Block gram(const J &y)const{
        return {v.T().times(y.v),v.T().times(y.r),r.T().times(y.v),r.T().times(y.r)};
    }
};
inline Block dyad(Twist a,Twist b){
    return {outer(a.v,b.v),outer(a.v,b.r),outer(a.r,b.v),outer(a.r,b.r)};
}
}
