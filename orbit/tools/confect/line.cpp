// Moving boundary for each die outlet. The independent variable along
// a strand is cumulative discharged volume / swollen sectional area.
// XPBD stretching, bending with plastic rest curvature, and persistent
// frictional contacts keep the strands distinct at self-contact.
#include "../lamina/geometry.h"
#include <string>
#include <numeric>
#include <iostream>
#include <chrono>
using std::vector;
struct Point {
    V x,v,prev,start,old,target,bend,turn;
    Real m=0,w=0,axial=0,age=0,hot=0;
    bool visible=false;
};
struct Line {
    V root,slope;
    int start=0,end=0,num=0,slot=0;
    Real r=0,span=0,step=0,length=0,flex=0,stretch=0;
    vector<Real> knots,flux,times;
    vector<V> axis;
};
struct Pair {
    int i,j;
    V n,fr;
    Real d=0,damping=0,J=0,last=0;
    bool fixed=false;
};
struct Coil {
    int N,fps,frames,sub,iters,total=0,clock=0;
    Real radius,exit,base,dt,drag,damp,plastic,mu,adhere,ratio,crush,angle;
    vector<Line> run;
    vector<Point> all;
    vector<Pair> contacts;
    vector<int> order,which;
    vector<Real> recent;
    std::ofstream motion,work,events;
    Real slide=0,traction=0,sink=0,pinch=0,spread=0,over=0,tension=0;
    void input(const std::string& path){
        std::ifstream f(path+"/line.in");
        f>>N>>frames>>fps>>sub>>iters>>exit>>radius>>drag>>damp>>plastic>>mu>>adhere>>ratio>>crush>>angle;
        dt=1./(fps*sub);base=0.;
        run.resize(N);
        for(int j=0;j<N;j++){
            auto &a=run[j];
            Real E,K,s;
            f>>a.root.x>>a.root.z>>a.r>>a.span>>E>>K>>s;
            a.root.y=exit;
            a.start=total;
            a.knots.resize(frames);a.axis.resize(frames);a.flux.resize(frames);
            for(int i=0;i<frames;i++)f>>a.knots[i]>>a.flux[i]>>a.axis[i].x>>a.axis[i].z;
            Real A=M_PI*a.r*a.r,I=.25*A*a.r*a.r;
            a.stretch=1.e-6*a.span/(dt*dt*E*A);a.flex=1.e-6*pow(a.span,3)/(dt*dt*K*I);
            a.num=int(a.knots.back()/a.span)+5;
            a.end=a.start;
            total+=a.num;
            Point p;
            p.m=.001194*A*a.span;
            for(int i=0;i<a.num;i++){which.push_back(j);all.push_back(p);}
        }
        assert(f.good());
        recent.assign(total*(total+1),-1.);
        motion.open(path+"/line.bin",std::ios::binary);
        events.open(path+"/marks.dat");
        work.open(path+"/reel.dat");
        std::cout<<total<<" strand quadrature sites at "<<1./dt<<" Hz\n";
    }
    void emit(Line& a,int frame,Real w){
        auto sample=[&](const auto& x){return x[frame-1]*(1.-w)+x[frame]*w;};
        a.length=sample(a.knots);a.slope=sample(a.axis)*angle;
        if(a.length<.0001)return;
        int n=int(a.length/a.span);
        a.end=a.start+n+2;
        assert(n<a.num-2);
        V out=unit(a.slope+V{0,-1,0});
        for(int j=a.start;j<a.end;j++){
            auto &p=all[j];p.axial=0;p.turn=V{};
            Real L=a.length-a.span*(j-a.start);
            if(!p.visible){
                p.visible=true;
                p.x=a.root+out*L;p.old=p.prev=p.x;
                p.v=sample(a.flux)*out;
            }
            p.start=p.x;
            p.w=L>.09*a.r?sqrt(clamp((L-.09*a.r)/(.42*a.r),0.,1.))/p.m:0.;
            if(!p.w){
                p.x=a.root+out*L;
                p.v=out*sample(a.flux);
            }else{
                p.v.y-=dt*9810.;
                p.x+=p.v*dt;
                p.age+=dt;
                order.push_back(j);
            }
        }
    }
    void find(){
        contacts.clear();
        auto add=[&](int i,int j,V n,Real d){
            Pair& p=contacts.emplace_back();p.i=i;p.j=j;p.n=n;p.d=d;
            p.fixed=j<0;
            if(p.fixed)p.last=-dot(all[i].v,n);
            else p.last=-dot(all[i].v-all[j].v,n);
        };
        std::sort(order.begin(),order.end(),[&](int a,int b){return all[a].x[0]<all[b].x[0];});
        for(int s=0;s<int(order.size());s++){
            int i=order[s];auto &pa=all[i];
            auto &a=run[which[i]];
            Real r=a.r;
            if(pa.x.y<r+.12)add(i,-1,V{0,1,0},r);
            Real bar=exit-r;
            if(pa.x.y>bar-.17&&i+4<a.end){
                V d={pa.x.x,0.,pa.x.z};
                if(sq(d)<radius*radius)add(i,-2,V{0,-1,0},-bar);
            }
            for(int k=s+1;k<int(order.size());k++){
                int j=order[k];auto &pb=all[j];
                auto &b=run[which[j]];
                V delta=pa.x-pb.x;
                Real d=r+b.r;
                if(delta.x<-d-.79)break;
                if(which[i]==which[j]&&abs(i-j)*a.span<d*1.175)continue;
                if(sq(delta)>(d+.37)*(d+.37))continue;
                add(i,j,unit(delta),d);
            }
        }
    }
    inline void stretch(Line& a,int j){
        auto &p=all[j],&q=all[j+1];
        V r=p.x-q.x;
        Real L=mag(r);
        if(L<1.e-10)return;
        V n=r/L;
        Real dv=dot(n,r-(p.start-q.start));
        Real C=L-a.span;
        Real x=-(C+a.stretch*p.axial+damp*dv)/(a.stretch+(1.+damp)*(p.w+q.w));
        p.axial+=x;p.x+=n*(x*p.w);q.x-=n*(x*q.w);
    }
    inline void flex(Line &a,int j){
        auto &p=all[j-1],&q=all[j],&r=all[j+1];
        V D=p.x+r.x-q.x*2.;
        V v=D-(p.start+r.start-q.start*2.);
        Real gamma=damp*1.821;
        V d=(D-q.bend+q.turn*a.flex+v*gamma)*(-1./(a.flex+(1.+gamma)*(p.w+4.*q.w+r.w)));
        p.x+=d*p.w;q.x-=d*(2.*q.w);r.x+=d*r.w;
        q.turn+=d;
    }
    inline void push(Pair& hit){
        Point& a=all[hit.i];
        Point& b=all[hit.fixed?0:hit.j];
        V p=hit.fixed?a.x:a.x-b.x;
        V change=p-(hit.fixed?a.start:a.start-b.start);
        Real C=dot(hit.n,p)-hit.d;
        Real sp=dot(hit.n,change);
        Real w=hit.fixed?a.w:a.w+b.w;
        Real alpha=crush*(hit.fixed?.213:1.);
        Real g=hit.fixed?.146:.091;
        Real inv=1./(w*(1.+g)+alpha);
        Real glue=hit.fixed?0.:adhere*clamp((.279-C)/.22,0.,1.)*dt*dt*1.e6;
        Real dl=max(-glue-hit.J,-(C+sp*g+alpha*hit.J)*inv);
        hit.J+=dl;
        V fr=hit.fr-(change-sp*hit.n)*(.854/(w+.146*alpha));
        Real m=(hit.fixed?.84:1.)*mu*max(0.,hit.J)+glue;
        if(sq(fr)>m*m)fr=unit(fr)*m;
        V F=hit.n*dl+(fr-hit.fr);
        hit.fr=fr;
        a.x+=F*a.w;
        if(!hit.fixed)b.x-=F*b.w;
    }
    void end(){
        for(auto& z:contacts){
            auto& p=all[z.i];auto& b=all[z.fixed?0:z.j];
            V rel=p.x-p.start-(z.fixed?V{}:b.x-b.start);
            Real n=dot(z.n,rel);
            Real speed=mag(rel-z.n*n);
            slide+=speed*mag(z.fr)/(dt*dt)*1.e-6;
            if(z.fixed)sink+=z.J/dt*1.e-6;
            Real overlap=z.d-dot(z.n,p.x-(z.fixed?V{}:b.x));
            over=max(over,overlap);
            Real t=clock*dt;
            int i=z.i*total+z.j;
            if(z.fixed)i=total*total+z.i;
            int nidx=z.fixed?i:z.j*total+z.i;
            Real impact=z.J/dt;
            if(t-recent[i]>.047&&z.last>44.&&impact>.54){
                recent[i]=recent[nidx]=t;
                events<<t<<" "<<z.i<<" "<<z.j<<" "<<p.x.x<<" "<<p.x.y<<" "<<p.x.z<<" "<<z.last<<" "<<impact<<" "<<speed/dt<<"\n";
            }
        }
        for(auto &a:run)if(a.end>a.start){
            for(int j=a.start;j<a.end-1;j++){
                auto& p=all[j];
                if(!p.w)continue;
                p.v=(p.x-p.start)*((1.-drag*dt)/dt);
                if(sq(p.v)>2800.*2800.)p.v=unit(p.v)*2800.;
                spread=max(spread,mag(p.v));
                if(j>a.start){
                    V b=(all[j-1].x+all[j+1].x-p.x*2.);
                    V dif=b-p.bend;Real q=mag(dif)/a.span;
                    pinch+=mag(p.turn)*q/(dt*dt)*1.e-6;
                    if(q>.139)p.bend+=dif*(dt*plastic*(q-.139)/q);
                    p.bend=p.bend*(1.-dt*.073);
                }
                Real len=mag(p.x-all[j+1].x)/a.span;
                tension=max(tension,fabs(1.-len));
            }
            int last=a.end-2;
            if(!all[last].w&&last>a.start)last--;
            if(last>=a.start)traction+=max(0.,all[last].axial/dt)*1.e-6;
        }
    }
    void integrate(int frame,int k){
        clock++;
        order.clear();
        for(auto &a:run)emit(a,frame,k/double(sub));
        find();
        for(int i=0;i<iters;i++){
            bool flip=(i+clock)&1;
            for(auto &a:run){
                if(!flip){
                    for(int j=a.start;j<a.end-1;j++)stretch(a,j);
                    for(int j=a.start+1;j<a.end-1;j++)flex(a,j);
                }else{
                    for(int j=a.end-2;j>=a.start;j--)stretch(a,j);
                    for(int j=a.end-2;j>a.start;j--)flex(a,j);
                }
            }
            if(flip)for(auto& z:contacts)push(z);
            else for(auto j=contacts.rbegin();j!=contacts.rend();j++)push(*j);
        }
        end();
    }
    void save(int frame){
        for(auto& p:all){
            float raw[]={float(p.x.x),float(p.x.y),float(p.x.z)};
            motion.write((char*)raw,sizeof(raw));
        }
        work<<frame<<" "<<slide*fps<<" "<<pinch*fps<<" "<<sink*fps<<" "<<traction*fps<<" "<<over<<" "<<tension<<" "<<spread<<" "<<contacts.size()<<"\n";
        slide=pinch=sink=traction=over=tension=spread=0.;
    }
    void solve(){
        auto start=std::chrono::steady_clock::now();
        save(0);
        for(int i=1;i<frames;i++){
            for(int k=1;k<=sub;k++)integrate(i,k);
            save(i);
        }
        std::cout<<"reel "<<std::chrono::duration<double>(std::chrono::steady_clock::now()-start).count()<<" s\n";
    }
};
int main(int argc,char**argv){
    if(argc!=2)return 1;
    Coil c;c.input(argv[1]);c.solve();
}
