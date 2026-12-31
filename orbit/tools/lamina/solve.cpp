// Offline simulation for the shell stack. Semi-implicit velocity stepping
// with pairwise sequential impulses, compliant translation & rotation of
// cohesive bonds, dynamic delamination and irreversible pore collapse.
#include "islands.h"
#ifdef FILLED
#include "paste.h"
#endif
#include <chrono>
#include <iostream>
#include <numeric>
#include <string>
using std::vector;
struct Range {int begin,count,slot,i,j;};
struct Stack {
    int count,n,hz,steps,iters,clock=0;
    Real dt,punch,fracture,slip,spongy,crumble,remnant;
    Real stage=0,highest=0,impulse=0,duration=0;
    Real viscosity=0,wrap=0;
    SheetSystem engine;
#ifdef FILLED
    Paste paste;
#endif
    vector<Plate> plate;
    vector<Spring> interfaces;
    vector<int> live,order;
    vector<int> adj;
    vector<WarmStart> old;
    vector<PlateContact> contacts;
    vector<Range> ranges;
    std::ofstream record,motion,events;
#ifdef CORE_WAX
    std::ofstream motionAudio,foldNote;
#endif
#ifdef FRIED
    std::ofstream pressure,breaks;
    Real lost=0,peakInterference=0,highestPin=0;
#endif
    std::string path;
    void load(std::string root){
        path=root+"/";
        std::ifstream in(path+"stack.in");
        int m;
        in>>count>>m>>hz>>steps>>iters>>punch>>fracture>>slip>>spongy>>crumble>>remnant;
#ifdef CORE_WAX
        in>>viscosity>>wrap;
        motionAudio.open(path+"felt.bin",std::ios::binary);
        foldNote.open(path+"force.dat");foldNote.precision(10);
#endif
        dt=1./(hz*steps);n=count+2;
        assert(in.good()&&count>=4&&n<5001);
#ifdef FILLED
        paste.read(path,dt);
#endif
        std::cout<<"plates "<<count<<" bonds "<<m<<" Hz "<<hz*steps<<" it "<<iters<<" yield "<<fracture<<"\n";
        plate.resize(n);
        for(int i=0;i<count;i++){plate[i].read(in);plate[i].update();}
        old.resize(n*n);adj.assign(n*n,-1);
        interfaces.resize(m);live.reserve(m);order.reserve(count);
        for(int i=0;i<count;i++)order.push_back(i);
        for(int i=0;i<m;i++){
            auto& a=interfaces[i];a.read(in,plate);
            adj[n*a.i+a.j]=adj[n*a.j+a.i]=i;
            live.push_back(i);
        }
        assert(in.good());
        contacts.reserve(20*count);ranges.reserve(7*count);
        motion.open(path+"chips.bin",std::ios::binary);
        record.open(path+"load.dat");events.open(path+"sounds.dat");
        record.precision(8);events.precision(8);
#ifdef FRIED
        pressure.open(path+"tactile.bin",std::ios::binary);
        breaks.open(path+"bursts.dat");
        breaks.precision(12);
#endif
    }
    void insert(int i,int j,Patch& p,bool lateral=false){
        if(p.size==0)return;
        int slot=lateral?j*n+i:i*n+j;
        auto& cache=old[slot];
        bool match=cache.tick==clock-1&&dot(p.axis,cache.normal)>.877;
        int start=(int)contacts.size();
        bool hard=j>=count;
        Plate& a=plate[i];Plate& b=plate[j];
        ranges.push_back({start,p.size,slot,i,j});
        bool used[4]={false,false,false,false};
        for(int k=0;k<p.size;k++){
            V J;
#ifdef FRIED
            Real priorMass=0;
#endif
            if(match){
                Real r=.236;int found=-1;
                for(int l=0;l<cache.count;l++){
                    if(used[l])continue;
                    Real d=sq(cache.old[l].spot-p.hit[k].p);
                    if(d<r){found=l;r=d;}
                }
                if(found>=0){
                    used[found]=true;J=cache.old[found].J;
#ifdef FRIED
                    priorMass=cache.old[found].previousMass;
#endif
                }
            }
            auto& point=contacts.emplace_back();
            Real coefficient=slip*(hard?.74:1.);
#ifdef FRIED
            // Oil released by pore collapse lowers sliding resistance.
            static const Real lubrication=parameter("OIL",0.);
            if(lubrication>0.){
                Real crushed=1.-(hard?a.crush:min(a.crush,b.crush));
                Real film=clamp((crushed-.041)/.285,0.,1.);
                coefficient*=1.-lubrication*film*film*(3.-2.*film);
            }
#endif
            point.prepare(engine.bodies[i],engine.bodies[j],p.hit[k],p.axis,dt,coefficient,spongy*(hard?.41:1.),J,hard,match);
#ifdef FRIED
            if(priorMass>0.){
                Real scale=std::min(1.,point.mass/priorMass);
                point.limit*=scale;point.friction=point.friction*scale;point.lambda=point.lambda*scale;
            }
#endif
        }
        cache.tick=clock;cache.count=p.size;cache.normal=p.axis;
    }
    void die(int i,Real bottom,Real upper,Real epsilon){
        const auto& a=plate[i].shape;
        if(a.lo.y>bottom+epsilon&&a.hi.y<upper-epsilon)return;
        Patch table,tool;
#if defined(CORE_WAX) || defined(FILLED) || defined(FRIED)
        Patch wall;
        wall.axis=-unit({a.mid.x,0.,a.mid.z});
#endif
        table.axis={0,-1,0};tool.axis={0,1,0};
        V u=a.axis*a.h;
        for(int k=0;k<a.count;k++)for(int side:{-1,1}){
            V p=a.p[k]+side*u;
            Real r=p.x*p.x+p.z*p.z;
            if(p.y<bottom+epsilon&&r<193.*193.)table.add(p,p.y-bottom);
#if defined(CORE_WAX) || defined(FILLED) || defined(FRIED)
            if(p.y>upper-epsilon&&r<(punch+epsilon)*(punch+epsilon)){
                Real dr=sqrt(r)-punch;
                Real dy=upper-p.y;
                if(dr>dy)wall.add(p,dr);else tool.add(p,dy);
            }
#else
            if(p.y>upper-epsilon&&r<punch*punch)tool.add(p,upper-p.y);
#endif
        }
        if(table.size){table.reduce();insert(i,count,table);}
        if(tool.size){tool.reduce();insert(i,count+1,tool);}
#if defined(CORE_WAX) || defined(FILLED) || defined(FRIED)
        if(wall.size){wall.reduce();insert(i,count+1,wall,true);}
#endif
    }
    void find(Real upper){
        contacts.clear();ranges.clear();
        constexpr Real margin=.084;
        for(int i=0;i<count;i++){
            auto& a=plate[i];
            a.normalImpulse=0;
            a.update();
        }
        for(int key:live)interfaces[key].prepare(dt);
        engine.prepare(plate,interfaces,live);
        for(int i=0;i<count;i++)die(i,0.,upper,margin);
        std::sort(order.begin(),order.end(),[&](int i,int j){return plate[i].shape.lo.y<plate[j].shape.lo.y;});
        for(int k=0;k<count;k++){
            int i=order[k];
            auto& a=plate[i].shape;
            V hi=a.hi+V{margin,margin,margin},lo=a.lo-V{margin,margin,margin};
            for(int s=k+1;s<count;s++){
                int j=order[s];
                auto& b=plate[j].shape;
                if(b.lo.y>hi.y)break;
                if(lo.x>b.hi.x||hi.x<b.lo.x||lo.z>b.hi.z||hi.z<b.lo.z)continue;
#ifdef FRIED
                // Preserve distant self-contact of a folding chip. Neighbours
                // separated by less than a short cut are already coupled by
                // the condensed flexural system through the rest of the cell.
                if(engine.bodies[i].group&&engine.bodies[i].group==engine.bodies[j].group&&dot(a.axis,b.axis)>.691)continue;
#endif
                int code=adj[n*i+j];if(code>=0&&interfaces[code].alive)continue;
                Patch p;
                if(i<j){if(manifold(a,b,margin,p))insert(i,j,p);}
                else if(manifold(b,a,margin,p))insert(j,i,p);
            }
        }
    }
    void finish(Real t){
        for(auto& r:ranges){
            auto& cache=old[r.slot];
            auto &a=plate[r.i],&b=plate[r.j];
            Real J=0,speed=0;V p;
            for(int k=0;k<r.count;k++){
                auto& c=contacts[r.begin+k];
#ifdef FRIED
                cache.old[k]={c.da+a.position,c.lambda,c.mass};
#else
                cache.old[k]={c.da+a.position,c.lambda};
#endif
#ifdef CORE_WAX
                a.plastic.add(a.rot.tr(c.da),a.rot.tr(-c.lambda));
                if(b.invMass)b.plastic.add(b.rot.tr(c.db),b.rot.tr(c.lambda));
                Real slide=max(.0,-dot(c.friction,b.speed(c.db)-a.speed(c.da)))*1.e-6;
                Real crash=max(.0,-c.speed)*c.limit*5.e-7;
                Real weight=b.invMass?.5:1.;
                for(auto p:{&a,&b})if(p->invMass){
                    p->collision+=crash*weight;p->sliding+=slide*weight;
                    p->clampForce+=c.limit;
                }
#endif
#ifdef FRIED
                if(c.limit>0.){
                    V rel=c.b->speed(c.db)-c.a->speed(c.da);
                    Real slide=max(0.,-dot(c.friction,rel))*1.e-6;
                    a.sliding+=slide*(b.invMass?.5:1.);
                    if(b.invMass)b.sliding+=slide*.5;
                    Real energy=max(0.,-c.speed)*c.limit*5.e-7;
                    a.impact+=energy*(b.invMass?.5:1.);
                    if(b.invMass)b.impact+=energy*.5;
                }
#endif
                J+=c.limit;speed=max(speed,-c.speed);p+=c.limit*cache.old[k].spot;
            }
            Real compression=fabs(dot(cache.normal,a.shape.axis));
            a.normalImpulse+=compression*J;
            b.normalImpulse+=fabs(dot(cache.normal,b.shape.axis))*J;
            if(r.j==count+1)impulse+=J*max(0.,cache.normal.y);
            if(speed>55.&&J>.095&&t>=0.&&t-cache.impact>.013){
                p=p/J;cache.impact=t;
                events<<"1 "<<t<<" "<<r.i<<" "<<r.j<<" "<<p.x<<" "<<p.y<<" "<<p.z<<" "<<speed<<" "<<J<<"\n";
            }
        }
        int k=0;
        Real soften=t<0?100.:fracture;
        for(int code:live){
            auto& a=interfaces[code];
            Real ratio=a.check(dt,soften);
#if defined(FRIED) && !defined(SURFACE_LOAD)
            if(ratio<=1.&&share>0){
                Real load=mag(a.J)+mag(a.K)/a.L;
                a.a->inherited+=load;
                a.b->inherited+=load;
            }
#endif
#ifdef CORE_WAX
            a.a->plastic.add(a.a->rot.tr(a.x),a.a->rot.tr(-a.J));
            a.b->plastic.add(a.b->rot.tr(a.y),a.b->rot.tr(a.J));
            // A paper jacket bridges the first fracture for a short time.
            // Its remaining tensile capacity is lost in peeling or slip.
            if(ratio>1. && a.core && wrap>0. && a.width>7.61){
                a.core=false;a.split=t;
                V x=a.a->position+a.x;
                events<<"3 "<<t<<" "<<a.i<<" "<<a.j<<" "<<x.x<<" "<<x.y<<" "<<x.z<<" "<<a.work<<" "<<a.width<<"\n";
                V T=a.a->rot.tr(a.J),K=a.a->rot.tr(a.K);
                foldNote<<t<<" "<<a.i<<" "<<T.x<<" "<<T.y<<" "<<T.z<<" "<<K.x<<" "<<K.y<<" "<<K.z<<" "<<a.work<<"\n";
                a.modulus*=jacketStrength;a.yield*=.327;a.fatigue=0.;
                live[k++]=code;
                continue;
            }
            if(!a.core){
                Real time=t-a.split;
                Real opening=mag(a.b->position+a.y-a.a->position-a.x);
                Q rot=(a.a->q.inv()*a.b->q)*a.rest.inv();
                Real peel=opening+1.103*a.width*sqrt(sq(rot.v)-.81*rot.v.y*rot.v.y);
                Real extent=jacketTravel*(.66+.213*sin(4.743*a.i)+.119*sin(7.519*a.j));
                ratio=(peel>extent||time>wrap&&peel>.146*extent||time>2.*wrap)?2.:0.;
            }
#endif
            if(ratio>1.){
                a.alive=false;
#ifdef FRIED
                lost+=a.work;
                a.unload();
                breaks<<code<<" "<<t<<" "<<a.begin<<" "<<a.work<<" "<<a.spent<<" "<<a.angle<<" "<<a.shear<<" "<<a.origin<<" "<<a.limit<<" "<<a.peak<<"\n";
#endif
                V p=a.a->position+a.x;
                events<<"0 "<<t<<" "<<a.i<<" "<<a.j<<" "<<p.x<<" "<<p.y<<" "<<p.z<<" "<<a.work<<" "<<a.width<<"\n";
            }else live[k++]=code;
        }
        live.resize(k);
        for(int i=0;i<count;i++){
            auto& p=plate[i];
#ifdef CORE_WAX
            Real last=p.plastic.spent;
            p.plastic.flow(dt,p.area*2*p.half,crumble*p.weak,viscosity);
            if(int(p.plastic.spent*10)>int(last*10)&&t>=0.){
                V x=p.position;
                events<<"2 "<<t<<" "<<i<<" 0 "<<x.x<<" "<<x.y<<" "<<x.z<<" "<<p.plastic.work<<" "<<p.plastic.spent<<"\n";
            }
#else
            // Through-thickness compaction of the porous crumb. Once a
            // partially collapsed cell is unloaded it retains its new gauge.
            Real pressure=(1.e-6*p.normalImpulse/dt)/(2*p.area);
#ifdef FRIED
            Real dens=(1.-p.crush)/(1.-remnant);
            Real threshold=crumble*p.weak*(1.+1.58*dens*dens+.0217*dens/max(.014,1.-dens));
            p.peak=max(pressure,p.peak);
#else
            Real threshold=crumble*p.weak;
#endif
            Real f=pressure/threshold;
            if(f>1.&&p.crush>remnant){
                Real last=p.crush;
#ifdef FRIED
                p.crush=max(remnant,p.crush-dt*min(36.,compactionRate*(f-1.)*(p.crush-remnant)));
                p.normalWork+=pressure*p.area*(last-p.crush)*2*p.half;
#else
                p.crush=max(remnant,p.crush-dt*min(18.,1.73*(f-1.)*(p.crush-remnant)));
#endif
                if(int(22*last)>int(22*p.crush)&&t>=0){
                    V v=p.position;
                    events<<"2 "<<t<<" "<<i<<" 0 "<<v.x<<" "<<v.y<<" "<<v.z<<" "<<f<<" "<<p.crush<<"\n";
                }
            }
#endif
        }
    }
#ifdef CORE_WAX
    // Short position projection after velocity integration. The signed
    // distance is to the whole cylindrical tool, including its side. A
    // section ejected under the lip must not be pulled over the die edge.
    void support(Plate& body,Real gap){
        const Real extent=body.radius*2.2;
        V p=body.position;
        if(p.y>extent&&p.y+extent<gap)return;
        Real rad=sqrt(p.x*p.x+p.z*p.z);
        if(rad>189.||rad>punch+extent&&p.y>=extent)return;
        V offset[60];
        M m=rotation(body.q);
        V thick=m.y*(body.half*body.plastic.yy);
        Real floor=1.e5;
        for(int i=0;i<body.n;i++){
            V r=m*body.plastic.map(body.local[i]);
            offset[i*2]=r+thick;offset[i*2+1]=r-thick;
            floor=min(floor,r.y-fabs(thick.y));
        }
        for(int j=0;j<3;j++){
            Real minY=-floor-.002,maxY=1.e5;
            Real outward=0;V axis;
            for(int k=0;k<2*body.n;k++){
                V a=offset[k]+p;
                if(a.y<gap+.001)continue;
                Real r=a.x*a.x+a.z*a.z;
                if(r>=punch*punch)continue;
                Real delta=punch-sqrt(r);
                if(delta<a.y-gap+.003||(offset[k].y-floor>gap+.1&&delta<4.)){
                    if(delta>outward){
                        outward=delta;
                        axis=unit({a.x,0.,a.z});
                    }
                }else maxY=min(maxY,gap+.002-offset[k].y);
            }
            if(outward>.0001){p+=axis*min(.19,outward+.0006);continue;}
            if(minY<=maxY)p.y=clamp(p.y,minY,maxY);
            else p.y=.5*(minY+maxY);
            break;
        }
        V d=p-body.position;
        if(sq(d)>.12*.12)d=unit(d)*.12;
        body.position+=d;
    }
#endif
    void step(Real t,Real height,Real velocity,Real gravity,Real drag){
        clock++;
#ifdef FRIED
        for(int i=0;i<count;i++)plate[i].quasistatic(dt,gravity);
#else
        for(int i=0;i<count;i++)plate[i].velocity.y-=dt*gravity;
#endif
        plate[count+1].velocity={0,velocity,0};
        find(height);
#ifdef FILLED
        paste.start(engine,height,punch,gravity);
#endif

        for(auto& c:contacts)c.start();
        for(int iter=0;iter<iters;iter++){
#ifdef FILLED
            paste.solve(iter);
#endif
            if((iter+clock)&1){

                for(auto& c:contacts)c.solve();
            }else{

                for(auto j=contacts.rbegin();j!=contacts.rend();j++)j->solve();
            }
        }
        engine.write(interfaces,live);
#ifdef FILLED
        paste.end(&plate[count+1]);
#endif
        finish(t);
        for(int i=0;i<count;i++){
#ifdef FRIED
            if(mag(plate[i].velocity)>17700.||mag(plate[i].omega)>10450.){
                auto& a=plate[i];
                std::cerr<<"overrun t="<<t<<" plate="<<i<<" x="<<a.position.x<<" y="<<a.position.y<<" z="<<a.position.z<<" v="<<mag(a.velocity)<<" omega="<<mag(a.omega)<<" rotation="<<a.q.w<<" mass="<<1./a.invMass<<"\n";
                for(auto& r:ranges)if(r.i==i||r.j==i){
                    for(int z=0;z<r.count;z++){
                        auto& q=contacts[r.begin+z];
                        std::cerr<<" impulse "<<r.i<<" "<<r.j<<" J="<<mag(q.lambda)<<" M="<<q.mass<<" mu="<<q.mu<<" pre="<<q.speed<<" wanted="<<q.bias<<"\n";
                    }
                }
                for(auto& s:interfaces)if(s.i==i||s.j==i)std::cerr<<"edge "<<s.i<<" "<<s.j<<" width="<<s.width<<" scale="<<s.scale<<" T="<<mag(s.J)<<" M="<<mag(s.K)<<" work="<<s.work<<" alive="<<s.alive<<"\n";
                return std::exit(4);
            }
#endif
            plate[i].advance(dt,drag,1.21*drag);
#ifdef CORE_WAX
            support(plate[i],height+dt*velocity);
#endif
        }
    }
    Real top(){
        Real h=0;
        for(int i=0;i<count;i++){plate[i].update();h=max(h,plate[i].shape.hi.y);}
        return h;
    }
    void save(int frame,Real gap){
        Real vmax=0;
        for(int i=0;i<count;i++){
            auto& p=plate[i];V c=p.position,v=p.q.v;
#ifdef CORE_WAX
            auto& F=p.plastic;
            float drive[]={float(p.sliding),float(p.collision),float(p.clampForce),float(p.velocity.x),float(p.velocity.y),float(p.velocity.z),float(p.omega.x),float(p.omega.y),float(p.omega.z)};
            motionAudio.write((char*)drive,sizeof(drive));
            p.collision=p.sliding=p.clampForce=0;
            float data[]={float(c.x),float(c.y),float(c.z),float(v.x),float(v.y),float(v.z),float(p.q.w),
                        float(F.xx),float(F.yy),float(F.zz),float(F.xz),float(F.spent),float(F.work)};
#else
            float data[]={float(c.x),float(c.y),float(c.z),float(v.x),float(v.y),float(v.z),float(p.q.w),float(p.crush)};
#endif
#ifdef FRIED
            float trace[]={float(p.peak),float(p.normalWork),float(p.sliding),float(p.impact),
                 float(p.velocity.x),float(p.velocity.y),float(p.velocity.z),
                 float(p.omega.x),float(p.omega.y),float(p.omega.z)};
            pressure.write(reinterpret_cast<char*>(trace),sizeof(trace));
            p.peak=p.normalWork=p.impact=p.sliding=0;
#endif
            motion.write(reinterpret_cast<char*>(data),sizeof(data));
            vmax=max(vmax,mag(p.velocity));
        }
#ifdef FILLED
        impulse+=paste.toolLoad;
        paste.save(frame,steps,hz);
#endif
        Real v=impulse*1.e-6*hz;
        record<<frame<<" "<<gap<<" "<<v<<" "<<live.size()<<" "<<vmax<<"\n";
        if(frame%(hz/6)==0){
            std::cout<<frame<<" gap "<<gap<<" N "<<v<<" live "<<live.size()<<" vmax "<<vmax<<" constraints "<<contacts.size()<<std::endl;
        }
        impulse=0;
    }
    void run(){
        auto start=std::chrono::steady_clock::now();
        std::ifstream timeline(path+"stroke.dat");
        int frames;Real settle;
        timeline>>frames>>settle;
        assert(timeline.good());
        for(int k=0;k<settle/dt;k++){
            step(k*dt-settle-1.e-4,500,0,9810*clamp((k+1)*dt/.036,.1,1.),k*dt<settle*.61?44:93.);
            if(k%28==0){
                Real v=0,omega=0;
                for(int j=0;j<count;j++){v=max(v,mag(plate[j].velocity));omega=max(omega,mag(plate[j].omega));}
                std::cout<<"settling "<<k<<" max "<<v<<" omega "<<omega<<" contacts "<<contacts.size()<<" highest "<<top()<<std::endl;
            }
        }
        for(auto& a:interfaces)a.fatigue=a.peak=0;
        for(int j=0;j<count;j++){plate[j].velocity={};plate[j].omega={};}
        highest=top();impulse=0;
#ifdef FILLED
        paste.pressure=paste.strain=paste.slip=paste.separation=paste.toolLoad=0.;
#endif
        std::cout<<"initial top "<<highest<<std::endl;
        Real prev=0;
        for(int i=0;i<frames;i++){
            Real a,b;timeline>>a>>b;
            Real gap=a*highest+b;
            for(int j=0;j<steps&&i>0;j++){
                Real t=(i-1+j*1./steps)/hz;
#ifdef FRIED
                step(t,prev+(gap-prev)*j/steps,(gap-prev)*hz,9810,7.8);
#elif defined(CORE_WAX)
                step(t,prev+(gap-prev)*j/steps,(gap-prev)*hz,9810,coreDrag);
#else
                step(t,prev+(gap-prev)*j/steps,(gap-prev)*hz,9810,9.27);
#endif
            }
            save(i,gap);
            prev=gap;
        }
#ifdef FRIED
        std::cout<<"broken cohesive work (mJ) "<<lost<<std::endl;
#endif
        std::cout<<"runtime "<<std::chrono::duration<double>(std::chrono::steady_clock::now()-start).count()<<" s\n";
    }
};
int main(int argc,char** argv){
    if(argc<2)return 1;
    Stack job;job.load(argv[1]);job.run();return 0;
}
