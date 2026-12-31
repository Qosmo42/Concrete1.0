#pragma once
#define API extern "C" __attribute__((visibility("default")))
namespace solid {
using U32=unsigned;
inline double root(double x){return __builtin_sqrt(x);}
inline double sq(double x){return x*x;}
inline double mag(double x){return __builtin_fabs(x);}
template<class T> inline T min(T a,T b){return a<b?a:b;}
template<class T> inline T max(T a,T b){return a>b?a:b;}
inline double limit(double x,double a=0.,double b=1.){return min(b,max(x,a));}
inline double ramp(double a,double b,double x){x=limit((x-a)/(b-a));return x*x*(3-2*x);}
constexpr double pi=3.14159265358979323846,tau=2*pi;
struct V{
    double x,y,z;
    inline V operator+(V q)const{return {x+q.x,y+q.y,z+q.z};}
    inline V operator-(V q)const{return {x-q.x,y-q.y,z-q.z};}
    inline V operator-()const{return {-x,-y,-z};}
    inline V operator*(double a)const{return {x*a,y*a,z*a};}
    inline V operator/(double a)const{return *this*(1./a);}
    inline double operator[](int i)const{return i==0?x:i==1?y:z;}
    inline double &operator[](int i){return i==0?x:i==1?y:z;}
    inline V &operator+=(V q){x+=q.x;y+=q.y;z+=q.z;return *this;}
    inline V &operator-=(V q){x-=q.x;y-=q.y;z-=q.z;return *this;}
    inline double dot(V q)const{return x*q.x+y*q.y+z*q.z;}
    inline V cross(V q)const{return {y*q.z-z*q.y,z*q.x-x*q.z,x*q.y-y*q.x};}
    inline double norm2()const{return x*x+y*y+z*z;}
    inline double norm()const{return root(norm2());}
    inline V unit()const{return *this/root(max(1.e-22,norm2()));}
};
constexpr V ex{1,0,0},ey{0,1,0},ez{0,0,1};
struct Mat{
    V u,v,w;
    inline V apply(V a)const{return u*a.x+v*a.y+w*a.z;}
    inline V reverse(V a)const{return {a.dot(u),a.dot(v),a.dot(w)};}
    inline Mat T()const{return {{u.x,v.x,w.x},{u.y,v.y,w.y},{u.z,v.z,w.z}};}
    inline void operator+=(Mat a){u+=a.u;v+=a.v;w+=a.w;}
    inline void addDyad(V a,V b){u+=a*b.x;v+=a*b.y;w+=a*b.z;}
    inline Mat scaled(double a)const{return {u*a,v*a,w*a};}
    inline Mat times(const Mat &a)const{return {apply(a.u),apply(a.v),apply(a.w)};}
    inline Mat invert()const{
        // SPD, diagonal pivot then Schur complement.
        const double a=1./max(1.e-14,u.x);
        const double l=u.y*a,m=u.z*a;
        const double b=1./max(1.e-14,v.y-l*u.y);
        const double n=(v.z-l*u.z)*b,q=l*n-m;
        const double c=1./max(1.e-14,w.z-m*u.z-n*n/b);
        const V x{a+l*l*b+q*q*c,-l*b-q*n*c,q*c};
        const V y{x.y,b+n*n*c,-n*c};
        return {x,y,{x.z,y.z,c}};
    }
};
inline Mat I(double s){return {ex*s,ey*s,ez*s};}
inline double arc(double y,double x){
    // atan2 for signed dihedral angle. Range reduce to [-tan(pi/8),tan(pi/8)].
    double a=mag(x),b=mag(y),u=min(a,b)/max(1.e-24,max(a,b));
    bool shift=u>.414213562373095;
    if(shift)u=(u-1.)/(u+1.);
    const double t=-u*u;
    double z=u*(1.+t*(1./3.+t*(1./5.+t*(1./7.+t*(1./9.+t*(1./11.+t*(1./13.+t*(1./15.+t/17.))))))));
    if(shift)z+=pi*.25;
    if(b>a)z=.5*pi-z;
    if(x<0)z=pi-z;
    return y<0?-z:z;
}
inline double wrap(double a){return a>pi?a-tau:(a< -pi?a+tau:a);}
}
