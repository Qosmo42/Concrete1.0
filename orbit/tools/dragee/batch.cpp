// Rigid sugar flakes bonded to a crushable interior. All material
// coordinates are in millimetres, gram masses and seconds.
#define COATED
#include "../lamina/islands.h"
#include <chrono>
#include <iostream>
#include <numeric>
#include <string>
using std::vector;
struct Range {int begin,count,slot,i,j;};
struct Batch {
    int count,n,hz,steps,iters,clock=0;
    Real dt,punch,fracture,slip,spongy,crumble,remnant,viscosity,damping;
    Real highest=0,impulse=0,peakOverlap=0,supportOverlap=0;
    SheetSystem engine;
    bool trace=false,precise=true,orient=true;
    vector<Plate> plate;
    vector<Spring> interfaces;
    vector<int> live,order,bonded,damaged;
    vector<WarmStart> old;
    vector<PlateContact> contacts;
    vector<Range> ranges;
    std::ofstream record,motion,events;
    std::string path;
    void load(std::string root){
        path=root+"/";trace=std::getenv("TRACE")!=nullptr;precise=!std::getenv("SOFTBASE");orient=!std::getenv("ORIGINAL");
        std::ifstream in(path+"stack.in");
        int m;
        in>>count>>m>>hz>>steps>>iters>>punch>>fracture>>slip>>spongy>>crumble>>remnant>>viscosity>>damping;
        dt=1./(hz*steps);n=count+2;
        assert(in.good()&&count>=4&&n<2001);
        std::cout<<"cells "<<count<<" bonds "<<m<<" Hz "<<hz*steps<<" it "<<iters<<" yield "<<fracture<<"\n";
        plate.resize(n);
        for(int i=0;i<count;i++){plate[i].read(in);plate[i].refresh=orient;plate[i].update();}
        old.resize(n*n);bonded.assign(n*n,-1);damaged.assign(n,0);
        interfaces.resize(m);live.reserve(m);order.reserve(count);
        for(int i=0;i<count;i++)order.push_back(i);
        for(int i=0;i<m;i++){
            auto& a=interfaces[i];a.read(in,plate);live.push_back(i);bonded[a.i*n+a.j]=bonded[a.j*n+a.i]=i;
        }
        assert(in.good());
        contacts.reserve(20*count);ranges.reserve(7*count);
        motion.open(path+"motion.bin",std::ios::binary);
        record.open(path+"load.dat");events.open(path+"sounds.dat");
        record.precision(8);events.precision(8);
    }
    void insert(int i,int j,Patch& p,bool lateral=false){
        if(!p.size)return;
        p.reduce();
        int slot=lateral?j*n+i:i*n+j;
        auto& cache=old[slot];
        bool match=cache.tick==clock-1&&dot(p.axis,cache.normal)>.877;
        int start=(int)contacts.size();
        bool hard=j>=count;
        auto& overlap=hard?supportOverlap:peakOverlap;
        if(trace&&!hard&&-p.hit[0].d>max(1.,overlap)){
            auto& a=plate[i];auto& b=plate[j];
            Real d=a.shape.low(-p.axis)+b.shape.low(p.axis);
            std::cout<<"test "<<clock<<" "<<i<<" "<<j<<" "<<a.layer<<" "<<b.layer<<" "<<p.hit[0].d
                     <<" vs "<<d<<" norm "<<mag(p.axis)<<" speed "<<mag(a.velocity)<<" "<<mag(b.velocity)
                     <<" angle "<<mag(a.omega)<<" "<<mag(b.omega)<<" plastic "<<a.plastic<<" "<<b.plastic<<"\n";
        }
        overlap=max(overlap,-p.hit[0].d);
        ranges.push_back({start,p.size,slot,i,j});
        bool used[4]={false,false,false,false};
        bool matte=plate[i].plastic>.01||plate[j].plastic>.01;
        Real mu=slip*(hard?.76:1.)*(matte?1.29:1.);
        for(int k=0;k<p.size;k++){
            V J;
            if(match){
                Real r=.136;int found=-1;
                for(int l=0;l<cache.count;l++){
                    if(used[l])continue;
                    Real d=sq(cache.old[l].spot-p.hit[k].p);
                    if(d<r){found=l;r=d;}
                }
                if(found>=0){used[found]=true;J=cache.old[found].J;}
            }
            auto& point=contacts.emplace_back();
            point.prepare(engine.bodies[i],engine.bodies[j],p.hit[k],p.axis,dt,mu,spongy*(hard?.27:1.),J,hard);
        }
        cache.tick=clock;cache.count=p.size;cache.normal=p.axis;
    }
    void die(int i,Real upper,Real epsilon){
        const auto& a=plate[i].shape;
        if(a.lo.y>epsilon&&a.hi.y<upper-epsilon)return;
        Patch table,tool,wall;
        table.axis={0,-1,0};tool.axis={0,1,0};
        wall.axis=-unit({a.mid.x,0.,a.mid.z});
        for(V p:a.p){
            Real r=p.x*p.x+p.z*p.z;
            if(p.y<epsilon&&r<193.*193.){
                table.add(p,p.y);
                if(table.size>=59)table.reduce();
            }
            if(p.y>upper-epsilon&&r<(punch+epsilon)*(punch+epsilon)){
                Real dr=sqrt(r)-punch;
                Real dy=upper-p.y;
                if(dr>dy){wall.add(p,dr);if(wall.size>=59)wall.reduce();}
                else{tool.add(p,dy);if(tool.size>=59)tool.reduce();}
            }
        }
        insert(i,count,table);insert(i,count+1,tool);insert(i,count+1,wall,true);
    }
    void find(Real upper){
        contacts.clear();ranges.clear();
        constexpr Real margin=.037;
        for(int i=0;i<count;i++)plate[i].update();
        for(int key:live)interfaces[key].prepare(dt);
        engine.prepare(plate,interfaces,live);
        for(int i=0;i<count;i++)die(i,upper,margin);
        std::sort(order.begin(),order.end(),[&](int i,int j){return plate[i].shape.lo.x<plate[j].shape.lo.x;});
        for(int k=0;k<count;k++){
            int i=order[k];
            auto& a=plate[i].shape;
            V hi=a.hi+V{margin,margin,margin},lo=a.lo-V{margin,margin,margin};
            for(int s=k+1;s<count;s++){
                int j=order[s];
                auto& b=plate[j].shape;
                if(b.lo.x>hi.x)break;
                if(lo.y>b.hi.y||hi.y<b.lo.y||lo.z>b.hi.z||hi.z<b.lo.z)continue;
                if(plate[i].layer==plate[j].layer){
                    if(!damaged[plate[i].layer])continue;
                    int joint=bonded[i*n+j];
                    if(joint>=0&&interfaces[joint].alive)continue;
                }
                Patch p;
                if(i<j){if(interact(a,b,margin,p))insert(i,j,p);}
                else if(interact(b,a,margin,p))insert(j,i,p);
            }
        }
    }
    void pressure(Plate& a,V normal,Real amount){
        if(!a.invMass)return;
        a.normalImpulse+=amount;
        if(amount>a.load){a.load=amount;a.compressed=normal;}
    }
    void finish(Real t){
        for(auto& r:ranges){
            auto& cache=old[r.slot];
            auto &a=plate[r.i],&b=plate[r.j];
            Real J=0,speed=0;V p;
            for(int k=0;k<r.count;k++){
                auto& c=contacts[r.begin+k];
                cache.old[k]={c.da+a.position,c.lambda};
                J+=c.limit;speed=max(speed,-c.speed);p+=c.limit*cache.old[k].spot;
            }
            pressure(a,cache.normal,J);pressure(b,-cache.normal,J);
            if(r.j==count+1)impulse+=J*max(0.,cache.normal.y);
            if(speed>34.&&J>.046&&t>=0.&&t-cache.impact>.018){
                p=p/J;cache.impact=t;
                events<<"1 "<<t<<" "<<r.i<<" "<<r.j<<" "<<p.x<<" "<<p.y<<" "<<p.z<<" "<<speed<<" "<<J<<"\n";
            }
        }
        int k=0;
        for(int code:live){
            auto& a=interfaces[code];
            Real ratio=t<0?0.:a.check(dt,fracture);
            // Once neighbouring cells no longer share a tangential
            // deformation gradient their common face cannot remain glued.
            // Estimate the opening at the four sides of the bond.
            Real tangent=0.;
            if((a.a->plastic+a.b->plastic)>.001){
                V U=a.a->rot*a.along,N=a.a->rot*a.n;
                auto shift=[&](V v){
                    auto& x=*a.a;auto& y=*a.b;
                    V first=x.rot*(x.F*x.rot.tr(v));
                    V other=y.rot*(y.F*y.rot.tr(v));
                    return mag(first-other);
                };
                tangent=max(shift(U)*a.width,shift(N)*a.t);
            }
            if(ratio>1.||tangent>.208){
                a.alive=false;damaged[a.a->layer]++;
                V p=a.a->position+a.x;
                events<<"0 "<<t<<" "<<a.i<<" "<<a.j<<" "<<p.x<<" "<<p.y<<" "<<p.z<<" "<<a.work<<" "<<a.width<<"\n";
            }else live[k++]=code;
        }
        live.resize(k);
        if(t<0)return;
        for(int i=0;i<count;i++){
            auto& p=plate[i];
            if(p.flake||p.plastic>remnant||p.load<=0.)continue;
            // Plastic return along the largest compressive impulse. Only
            // near-opposed contacts squeeze the core. The extra area comes
            // from lateral flow, with a small permanent volumetric loss.
            Real other=p.normalImpulse-p.load;
            Real stress=(1.e-6*min(p.load,other)/dt)/p.area;
            Real threshold=crumble*p.weak*(1.+.61*p.plastic*p.plastic);
            if(stress>threshold){
                Real amount=min(remnant-p.plastic,dt*min(18.,viscosity*(stress/threshold-1.)));
                V e=p.rot.tr(p.compressed);
                Real a=exp(-amount),b=exp(.444*amount);
                M step=diagonal({b,b,b})+outer(e,e)*(a-b);
                p.F=step*p.F;
                Real last=p.plastic;p.plastic+=amount;
                if(int(last*9)<int(p.plastic*9)){
                    V x=p.position;
                    events<<"2 "<<t<<" "<<i<<" 0 "<<x.x<<" "<<x.y<<" "<<x.z<<" "<<stress<<" "<<p.plastic<<"\n";
                }
            }
        }
    }
    void support(Plate& body,Real gap){
        const Real extent=body.radius*(orient?2.37:1.71);
        V c=body.position;
        if(c.y>extent&&c.y+extent<gap)return;
        if(sq({c.x,0,c.z})>(193.+extent)*(193.+extent))return;
        M w=rotation(body.q),rot=w*body.F;
        Real low=1.e6,high=-1.e6;
        // Project against the union of the two solid tools. At the corner
        // allow radial escape by the shortest route.
        Real out=0;V dir;
        for(V v:body.local){
            V p=rot*v+c;
            Real r=p.x*p.x+p.z*p.z;
            if(r<193.*193.)low=min(low,p.y);
            if(r>punch*punch)continue;
            if(p.y>gap&&punch-sqrt(r)<p.y-gap){
                Real d=punch-sqrt(r);
                if(d>out){out=d;dir=unit({p.x,0.,p.z});}
            }else high=max(high,p.y);
        }
        Real A=-low-.002,B=gap-high+.002;
        if(A<=0.&&B>=0.&&out==0.)return;
        if(out>0.)c+=dir*min(.086,out);
        if(A>B&&orient&&(body.flake||body.plastic>.74*remnant)){
            // Find the short rotation which puts a thin fragment back
            // on its broad face, before allowing any further compression.
            // Without this correction, repeated tipping and flattening can
            // drive even a piece of the brittle coating to infinite width.
            for(int k=0;k<4;k++){
                V top,bottom;low=1.e6;high=-1.e6;
                for(V v:body.local){
                    V p=rot*v+c;
                    if(p.y<low){low=p.y;bottom=p;}
                    Real r=p.x*p.x+p.z*p.z;
                    if(r<punch*punch&&p.y>high){high=p.y;top=p;}
                }
                A=-low-.002;B=gap-high+.002;
                if(A<=B||k==3)break;
                V axis=cross({0,1,0},top-bottom);
                Real len=sq(axis);
                if(len<.005)break;
                V d=axis*min(.018/sqrt(len),(A-B+.001)/len);
                body.q=(Q{.5*d,1.}*body.q).normalize();
                Real roll=dot(body.omega,axis)/len;
                if(roll<0.)body.omega-=axis*(.92*roll);
                w=rotation(body.q);rot=w*body.F;
            }
        }
        if(A>B&&precise){
            // A jammed fragment no longer fits the remaining distance.
            // Compress along the platen normal, conserving most volume.
            // Solve the new centre height on this deformed shape.
            Real dp=min(orient?max(.0,1.74-body.plastic):.138,log1p((A-B)/gap));
            V e=w.tr({0,1,0});
            Real a=exp(-dp),b=exp(.382*dp);
            body.F=(diagonal({b,b,b})+outer(e,e)*(a-b))*body.F;
            body.plastic+=dp;
            A=-c.y-a*(low-c.y)-.002;
            B=gap-c.y-a*(high-c.y)+.002;
        }else if(A>B&&body.plastic>0.&&body.plastic<remnant){
            Real step=min({.011,remnant-body.plastic,log(1.+(A-B)/gap)});
            V e=w.tr({0,1,0});
            Real a=exp(-step),b=exp(.446*step);
            body.F=(diagonal({b,b,b})+outer(e,e)*(a-b))*body.F;
            body.plastic+=step;
        }
        Real fix=A<=B?clamp(.0,A,B):.5*(A+B);
        if(precise){
            c.y+=fix;
            if(fabs(fix)>1.e-5&&fix*body.velocity.y<0.){
                Real v=clamp(.72*fix/dt,-fabs(body.velocity.y),fabs(body.velocity.y));
                body.velocity.y+=v;
            }
        }else c.y+=clamp(fix,-.132,.132);
        body.position=c;
    }
    void step(Real t,Real height,Real velocity,Real gravity,Real drag){
        clock++;
        for(int i=0;i<count;i++)plate[i].velocity.y-=dt*gravity;
        plate[count+1].velocity={0,velocity,0};
        find(height);
        for(auto& c:contacts)c.start();
        for(int iter=0;iter<iters;iter++){
            if((iter+clock)&1)for(auto& c:contacts)c.solve();
            else for(auto j=contacts.rbegin();j!=contacts.rend();j++)j->solve();
        }
        engine.write(interfaces,live);
        finish(t);
        for(int i=0;i<count;i++){plate[i].advance(dt,drag);support(plate[i],height+velocity*dt);}
    }
    Real top(){
        Real h=0;
        for(int i=0;i<count;i++){plate[i].update();h=max(h,plate[i].shape.hi.y);}
        return h;
    }
    void save(int frame,Real gap){
        Real vmax=0,mean=0;int flows=0;
        for(int i=0;i<count;i++){
            auto& p=plate[i];V c=p.position,v=p.q.v;
            auto& F=p.F;
            float data[]={float(c.x),float(c.y),float(c.z),float(v.x),float(v.y),float(v.z),float(p.q.w),
                          float(F.x.x),float(F.x.y),float(F.x.z),float(F.y.x),float(F.y.y),float(F.y.z),
                          float(F.z.x),float(F.z.y),float(F.z.z),float(p.plastic)};
            motion.write(reinterpret_cast<char*>(data),sizeof(data));
            vmax=max(vmax,mag(p.velocity));
            if(p.plastic>.003){flows++;mean+=p.plastic;}
        }
        Real v=impulse*1.e-6*hz;
        record<<frame<<" "<<gap<<" "<<v<<" "<<live.size()<<" "<<vmax<<" "<<peakOverlap<<" "<<supportOverlap<<" "<<flows<<" "<<mean/max(1,flows)<<"\n";
        if(frame%(hz/6)==0){
            std::cout<<frame<<" gap "<<gap<<" N "<<v<<" live "<<live.size()<<" vmax "<<vmax<<" contacts "<<contacts.size()
                     <<" overlaps "<<peakOverlap<<" "<<supportOverlap<<" soft "<<flows<<std::endl;
        }
        peakOverlap=supportOverlap=impulse=0;
    }
    void run(){
        auto start=std::chrono::steady_clock::now();
        std::ifstream timeline(path+"stroke.dat");
        int frames;Real settle;
        timeline>>frames>>settle;
        assert(timeline.good());
        for(int k=0;k<settle/dt;k++){
            step(k*dt-settle-1.e-4,500,0,9810*clamp((k+1)*dt/.033,.1,1.),k*dt<settle*.61?29:63.);
            if(k%49==0){
                Real v=0;
                for(int j=0;j<count;j++)v=max(v,mag(plate[j].velocity));
                std::cout<<"settling "<<k<<" max "<<v<<" contacts "<<contacts.size()<<" highest "<<top()<<std::endl;
            }
        }
        for(auto& a:interfaces)a.fatigue=a.peak=0;
        for(int j=0;j<count;j++){plate[j].velocity={};plate[j].omega={};}
        highest=top();impulse=0;
        std::cout<<"initial top "<<highest<<std::endl;
        Real prev=0;
        for(int i=0;i<frames;i++){
            Real a,b;timeline>>a>>b;
            Real gap=a*highest+b;
            for(int j=0;j<steps&&i>0;j++){
                Real t=(i-1+j*1./steps)/hz;
                step(t,prev+(gap-prev)*j/steps,(gap-prev)*hz,9810,damping);
            }
            save(i,gap);
            prev=gap;
        }
        std::cout<<"runtime "<<std::chrono::duration<double>(std::chrono::steady_clock::now()-start).count()<<" s\n";
    }
};
int main(int argc,char** argv){
    if(argc<2)return 1;
    Batch job;job.load(argv[1]);job.run();return 0;
}
