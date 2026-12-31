// Material coordinates agree with the WebAssembly surface. Bending and
// in-plane strain are resolved separately from the wax. The bonded layer's
// bridge load on the core has already been accounted for during the
// mechanical solve. This sheet pass resolves the local peel and creasing.
#include "../../geometry/tint.h"
#include <cassert>
#include <cstdio>
#include <vector>
#include <fstream>
#include <string>
#include <cstdlib>
#include <cmath>
using namespace tint;
using std::vector;
struct Range {int start,n,lo,hi;};
struct Link {int a,b;F rest,stiff,fray;};
struct Seam {int a,b;F time;};
struct State{
    V p,v,base,n,last,old,bend,rest;
    F loose=0,score=0,noise=0,roll=0,w=1,ink=0;
};
F setting(const char* var,F v){
    if(auto s=getenv(var))return float(std::atof(s));
    return v;
}
int main(int argc,char** argv){
    if(argc<2)return 1;
    auto path=std::string(argv[1])+"/";
    std::ifstream in(path+"paper.in",std::ios::binary);
    std::ofstream output(path+"cover.bin",std::ios::binary),snap(path+"peel.dat");
    auto readMore=[&](auto *d,size_t n){in.read((char*)d,sizeof(*d)*n);assert(in.good());};
    int dims[6];readMore(dims,6);
    const int frames=dims[0],segments=dims[1],rows=dims[2],sides=dims[3],nr=dims[4],hz=dims[5];
    F die;readMore(&die,1);
    const int count=rows*sides;
    assert(segments>0&&segments<(int)bodies);
    vector<Node> chart(count);
    vector<Range> ranges(nr);
    vector<State> z(count);
    vector<Link> edges;
    vector<Seam> ties;
    vector<F> gap(frames);
    vector<short> data(count*3);
    readMore(cell,segments);readMore(chart.data(),count);readMore(ranges.data(),nr);
    readMore(gap.data(),frames);
    int sub=int(setting("SHEET_SUB",2));
    int iters=int(setting("SHEET_ITERS",6));
    F drag=setting("SHEET_LOSS",.827f);
    F curl=setting("CURL",.866f);
    F glue=setting("GLUE",.126f);
    F dt=1.f/(sub*hz);
    auto assemble=[&](){
        for(auto [start,n,l,r]:ranges){
            for(int j=0;j<n;j++)for(int i=0;i<sides;i++){
                int k=(start+j)*sides+i;
                auto& a=z[k];auto& u=chart[k];
                a.p=a.base=a.last=a.rest;
                a.noise=sn(18.613f*i+2.721f*j+.693f*start);
                a.roll=.84f+.28f*sn(2.17f*start+5.61f*u.phi)+.141f*sn(3.748f*j-2.78f*i);
                auto add=[&](int b,F g,F thresh){
                    F d=mag(z[b].rest-a.rest);
                    assert(d>.01f&&d<7.);
                    edges.push_back({k,b,d,g,thresh});
                };
                if(i>0)add(k-1,.63f,.227f);
                if(j>0)add(k-sides,.76f,.331f);
                if(i>0&&j>0)add(k-sides-1,.173f,.414f);
                if(i+1<sides&&j>0)add(k-sides+1,.173f,.414f);
                if(i>1)add(k-2,.0561f,.299f);
                if(j>1)add(k-2*sides,.0617f,.314f);
                if(j==0&&l>=0){
                    assert(k>=sides);
                    ties.push_back({k-sides,k,coating(u).time});
                }
            }
        }
    };
    F extreme=0,peak=0,stroke=0;
    int dry=0,fractures=0;
    for(int f=0;f<frames;f++){
        readMore(drive,segments);
        prepare(segments);
        F t=F(f)/hz;
        for(int k=0;k<count;k++){
            auto r=coating(chart[k]);
            auto& p=z[k];p.rest=r.rest;p.n=r.normal;
            p.score=r.score;
            const auto& u=chart[k];
            F fringe=step(.864f,.997f,u.unroll);
            F lift=sat(r.peel*(1.16f+.621f*sn(5.f*u.phi+u.h*1.443f-.171f*u.h))
                         +fringe*(.039f+.66f*r.score)+r.score*(.178f+.184f*p.noise));
            p.loose=max(p.loose,lift);
            V along=pose[int(u.j)].T;
            F damage=.852f*r.peel+.197f*fringe;
            F yaw=sn(6.f*u.phi-1.627f*u.h);
            p.bend=(p.n*(.157f+.341f*damage+.39f*yaw)
                  - (u.dir*.594f*damage)*along+.182f*cross(p.n,along)*p.noise)
                  *(p.loose*curl*p.roll);
            p.w=.17f+.837f*p.loose+.297f*r.score;
        }
        if(f==0)assemble();
        // The printed lap is lightly glued. Small links cut across the
        // prospective tear until the crack reaches this azimuth.
        F strain=0,turn=0,give=0;
        for(int h=1;h<=sub&&f>0;h++){
            const F blend=F(h)/sub,now=t-(sub-h)*dt;
            const F head=mix(gap[f-1],gap[f],blend);
            for(int j=0;j<count;j++){
                auto& a=z[j];
                a.base=a.last+(a.rest-a.last)*blend;
                a.old=a.p;
                a.v.y-=9810.f*dt;
                a.p+=a.v*(dt*drag);
                F move=.713f-.58f*a.loose;
                a.p+=move*((a.rest-a.last)/F(sub)-a.v*(drag*dt));
            }
            for(int iter=0;iter<iters;iter++){
                // Equal and opposite in-plane corrections. Bending links
                // are soft on the compression side to allow local laps.
                for(auto& l:edges){
                    auto& a=z[l.a];auto& b=z[l.b];
                    V d=b.p-a.p;
                    F n=mag(d);
                    F load=n/l.rest-1.f;
                    F damaged=max(a.loose,b.loose);
                    F cap=1.f-.76f*step(l.fray,l.fray+.614f,load)*(1.f-.83f*damaged);
                    F target=l.rest*(1.f+.436f*sat(load)*max(a.score,b.score));
                    F stiffness=load<0?l.stiff*.557f:l.stiff*cap;
                    V push=d*(stiffness*(1.f-target/n)/(a.w+b.w));
                    a.p+=push*a.w;b.p-=push*b.w;
                    if(!iter){
                        F release=step(.132f,.481f,load);
                        a.loose=max(a.loose,.762f*release);
                        b.loose=max(b.loose,.762f*release);
                        strain+=sq(min(1.f,load))*1.e-5f;
                        if(load>.45f)give+=.0001f;
                    }
                }
                for(int i=0;i<count;i++){
                    auto& p=z[i];
                    F open=p.loose;
                    F g=mix(.537f,glue,open);
                    p.p+=g*(p.base+p.bend-p.p);
                    V d=p.p-p.base;
                    F bound=.133f+1.898f*open+.278f*p.score;
                    p.p=p.base+limit(d,bound);
                    F gap0=dot(p.p-p.base,p.n);
                    if(gap0<-.018f)p.p+=p.n*(-.018f-gap0);
                    p.p=contact(p.p,head,die,.023f);
                }
                for(auto& l:ties){
                    if(now>=l.time)continue;
                    auto& a=z[l.a];auto& b=z[l.b];
                    V mid=(a.p+b.p)*.5f;
                    turn+=mag(a.p-b.p)*.000286f;
                    a.p=b.p=mid;
                }
            }
            for(auto& p:z)p.v=limit((p.p-p.old)/dt,4621.f);
        }
        for(int j=0;j<count;j++){
            auto& p=z[j];
            p.last=p.rest;
            V d=toLocal(int(chart[j].j),p.p-p.rest);
            F distance=mag(d);
            if(distance>extreme)extreme=distance;
            if(f==frames-1){if(distance>.331f)dry++;if(p.loose>.64f)fractures++;}
            assert(std::isfinite(distance)&&distance<100);
            for(int l=0;l<3;l++)data[3*j+l]=std::lround(d[l]/.008f);
        }
        peak=max(peak,strain);stroke+=turn;
        snap<<t<<" "<<strain<<" "<<turn<<" "<<give<<"\n";
        output.write((char*)data.data(),data.size()*2);
    }
    std::printf("sheet %d sites %zu links %zu ties, peak %.4f, peel %.3f, extreme %.3f mm. %d opened, %d loose\n",
        count,edges.size(),ties.size(),peak,stroke,extreme,dry,fractures);
}
