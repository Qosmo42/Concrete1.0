#include "interaction.hpp"

struct Assembly : System {
    vector<Body> bodies;
    vector<Bridge> joints;
    vector<Pair> pairs;
    vector<Pair*> current;
    vector<double> clock;
    double maxSpeed=0.,work=0.,distance=0.;
    int scan=0;
    // Optional native checkpoints for reproducing short-lived contacts.
    // Only restore local output produced by the same executable.
    int checkpoint(FILE* f,bool write,int index,double& elapsed){
        auto bytes=[&](void* x,size_t n){
            if(write)assert(std::fwrite(x,1,n,f)==n);
            else assert(std::fread(x,1,n,f)==n);
        };
        auto item=[&](auto& x){bytes(&x,sizeof(x));};
        auto list=[&](auto& x){
            size_t n=x.size();
            item(n);assert(n<1000000);
            if(!write)x.resize(n);
            if(n)bytes(x.data(),n*sizeof(x[0]));
        };
        item(index);item(elapsed);item(t);item(maxCorrection);item(peakTool);item(work);
        item(scan);item(distance);item(peakV);item(maxTilt);
        list(bodies);list(joints);list(pairs);list(touch);list(sounds);
        vector<int> which;
        if(write)for(auto e:current)which.push_back(int(e-pairs.data()));
        list(which);
        if(!write)for(auto k:which)current.push_back(&pairs[k]);
        std::fclose(f);
        return index;
    }
    void init(FILE* file){
        int count;
        assert(std::fscanf(file,"%d %d %d %lf",&count,&nFrames,&hz,&die)==4);
        assert((count&1)==0&&count>0&&count<257);
        sub=int(setting("SUB",136));
        dt=1000./(sub*hz);
        mass=unitMass*(setting("PHYSICAL",0.)?1.:inertial*sq(dt/.00158));
        elasticTime=setting("VISC",1.319);
        std::mt19937 rng(68721);
        std::uniform_real_distribution<double> random(.829,1.156);
        std::printf("Clutch %d halves, %d frames, dt %.6g ms effective mass %.5g g, die %.3f\n",count,nFrames,dt,mass,die);
        bodies.resize(count);
        touch.resize(count);
        for(int j=0;j<count;j++){
            Body& b=bodies[j];
            b.id=j;b.which=j/2;b.hand=j%2?1:-1;
            assert(std::fscanf(file,"%d %d %lf %lf %lf %lf %lf %lf %lf %lf %lf %lf",
               &b.row,&b.label,&b.x.x,&b.x.y,&b.x.z,&b.q.r.x,&b.q.r.y,&b.q.r.z,&b.q.s,&b.factor,&b.modulus,&b.weak)==12);
            b.reset();
        }
        for(int j=0;j<count;j+=2){
            Bridge b;
            b.a=j;b.b=j+1;
            b.limit=bodies[j].weak;
            for(int k=0;k<6;k++){
                auto& e=b.edge[k];
                double side=(k%2?1.:-1.);
                e.offset=k<2?V{0.,.884,side*5.728}:k<4?V{0.,-.787,side*7.116}:V{0.,.043,side*6.943};
                e.scale=random(rng)*(k<2?1.16:1.);
                e.stiffness=(k<2?4750.:3430.)*random(rng);
            }
            joints.push_back(b);
        }
        int countLinks=0;
        for(int i=0;i<count;i++)for(int j=i+1;j<count;j++){
            Body& a=bodies[i];Body& b=bodies[j];
            Pair p;
            p.a=i;p.b=j;
            if(a.which==b.which)p.bridge=a.which;
            if(a.row+1==b.row)p.bind(a,b);
            if(!p.free)countLinks+=p.count;
            pairs.push_back(p);
        }
        clock.resize(nFrames);
        for(int k=0;k<nFrames;k++)assert(std::fscanf(file,"%lf",&clock[k])==1);
        std::printf("seams %zu links %d\n",joints.size(),countLinks);
        std::fflush(stdout);
    }
    void update(){
        current.clear();
        for(auto& a:bodies){
            a.prior=a.x;
            a.lastPos=a.ax[1];
        }
        for(auto& p:pairs){
            auto& a=bodies[p.a];auto& b=bodies[p.b];
            if(!a.awake||!b.awake)continue;
            p.withdraw(a,b);
            V d=a.x-b.x;
            if(p.free){
                // Compression contact must be present before a seam is completely torn.
                if(p.bridge!=-1&&joints[p.bridge].split==0.&&dot(d,a.ax[0])< -15.99&&dot(a.ax[0],b.ax[0])>.99999999)continue;
                if(d.mag2()>sq(29.7))continue;
                V span=a.bounds+b.bounds;
                if(abs(d.x)>span.x+1.52||abs(d.y)>span.y+1.52||abs(d.z)>span.z+1.52)continue;
            }
            current.push_back(&p);
        }
        scan=0;distance=0.;
    }
    double integrate(double gap,double dy){
        press=gap;velocity=dy;
        forceTop=forceBed=0.;contacts=0;
        for(auto& a:bodies)if(a.awake)a.reset();
        if(distance>.594||scan>=21||!t)update();
        for(auto& j:joints){
            if(!j.parted){
                auto& A=bodies[j.a];auto& B=bodies[j.b];
                if(!A.awake||!B.awake)continue;
                j.resist(A,B,*this);
                if(j.parted)distance=1.;
            }
        }
        live=0;
        for(auto* candidate:current){
            Pair& p=*candidate;
            auto& a=bodies[p.a];auto& b=bodies[p.b];
            surface(a,b,p);
            if(!p.free){p.interlock(a,b,*this);if(!p.free)live++;}
        }
        double motion=0.;
        for(auto& a:bodies)if(a.awake){
            plate(a,true);plate(a,false);
            double dw=a.advance();
            work+=dw;
            double v=a.v.mag2(),w=a.w.mag2();
            peakV=max(peakV,v);maxTilt=max(maxTilt,w);
            motion=max(motion,v+185.*w+.75*sq(a.wall.v)+sq(a.pin.v));
            if(a.x.y<-92.||abs(a.x.x)>392.||abs(a.x.z)>392.){
                a.awake=false;a.v=a.w=V{};distance=1.;
            }
            if(!std::isfinite(v)||v>1400.||w>9.){
                std::fprintf(stderr,"unstable %.8g id %d v %.5g rot %.5g wall %.5g %.5g cap %.5g f %.5g pos %.4g %.4g %.4g\n",
                     t,a.id,sqrt(v),sqrt(w),a.wall.d,a.wall.v,a.pin.d,a.force.length(),a.x.x,a.x.y,a.x.z);
                std::exit(6);
            }
        }
        distance+=dt*sqrt(3.*motion);
        scan++;
        return forceTop;
    }
    void save(FILE* file,double force,double bed,double peak,int index){
        double compressed=0.,cap=0.,reach=0.,a=0.;
        broken=0;
        for(auto& j:joints)broken+=j.parted;
        double header[]={clock[index],force,bed,peak,work,double(live),double(broken),maxCorrection,peakTool};
        std::fwrite(header,sizeof(double),std::size(header),file);
        for(auto& b:bodies){
            double pos[]={b.x.x,b.x.y,b.x.z,b.q.r.x,b.q.r.y,b.q.r.z,b.q.s,b.wall.d,b.pin.d,
                          b.wall.p,b.pin.p,joints[b.which].split,b.awake?1.:0.,b.wall.work,b.pin.work,
                          b.v.x,b.v.y,b.v.z,b.w.x,b.w.y,b.w.z};
            std::fwrite(pos,sizeof(double),std::size(pos),file);
            compressed=max(compressed,b.wall.d);cap=max(cap,b.pin.d);
            if(b.awake)reach=max(reach,std::hypot(b.x.x,b.x.z));
            else a+=1;
        }
        if(index%24==0||index==nFrames-1){
            std::printf("%4d at %6.3f gap %7.3f load %6.2f R %6.2f crest %6.2f, d %.3f pins %.3f W %.1f intact %d crack %d span %6.1f left %g max %.3f %.3f v %.2f rot %.2f\n",
                 index,t*.001,clock[index],force*.001,bed*.001,peak*.001,compressed,cap,work*.001,live,broken,reach,a,
                 maxCorrection,peakTool,sqrt(peakV),sqrt(maxTilt));
            std::fflush(stdout);std::fflush(file);
        }
    }
    int run(std::string stem){
        FILE* f=std::fopen((stem+".txt").c_str(),"r");
        if(!f)return 2;
        init(f);std::fclose(f);
        FILE* out=std::fopen((stem+".bin").c_str(),"wb");
        if(!out)return 3;
        t=0.;save(out,0.,0.,0.,0);
        double elapsed=0.;
        int limit=min(nFrames,int(setting("STOP",nFrames)));
        int first=1,checkpointFrame=int(setting("SAVE_AT",-1));
        vector<int> unloads;
        if(const char* list=std::getenv("UNLOAD_AT")){
            FILE* g=std::fopen(list,"r");assert(g);
            int k;
            while(std::fscanf(g,"%d",&k)==1)unloads.push_back(k);
            std::fclose(g);
        }
        if(const char* p=std::getenv("FROM_CHECKPOINT")){
            FILE* f=std::fopen(p,"rb");assert(f);
            first=checkpoint(f,false,0,elapsed)+1;
            assert(std::fseek(out,long(first*(9+21*bodies.size())*sizeof(double)),SEEK_SET)==0);
        }
        for(int j=first;j<limit;j++){
            double force=0.,bed=0.,peak=0.;
            double velocity=(clock[j]-clock[j-1])/(dt*sub);
            for(int i=0;i<sub;i++){
                t=elapsed;
                double load=integrate(lerp(clock[j-1],clock[j],(i+1.)/sub),velocity);
                force+=load;peak=max(peak,load);bed+=forceBed;
                elapsed+=dt;
            }
            save(out,force/sub,bed/sub,peak,j);
            if(!unloads.empty()&&std::binary_search(unloads.begin(),unloads.end(),j)){
                auto path=stem+"."+std::to_string(j)+".state";
                FILE* f=std::fopen((path+".tmp").c_str(),"wb");assert(f);
                checkpoint(f,true,j,elapsed);
                assert(std::rename((path+".tmp").c_str(),path.c_str())==0);
            }
            if(j==checkpointFrame){
                FILE* f=std::fopen((stem+".state").c_str(),"wb");assert(f);
                checkpoint(f,true,j,elapsed);
            }
        }
        std::fclose(out);
        FILE* events=std::fopen((stem+".hits").c_str(),"wb");
        if(!events)return 4;
        for(const auto& h:sounds){
            double row[]={h.time*.001,double(h.type),double(h.a),double(h.b),h.p.x,h.p.y,h.p.z,h.n.x,h.n.y,h.n.z,
              h.speed,h.work,h.peak};
            std::fwrite(row,sizeof(double),std::size(row),events);
        }
        std::fclose(events);
        return 0;
    }
};
int main(int argc,char** argv){
    if(argc<2)return 3;
    auto begin=std::chrono::steady_clock::now();
    Assembly world;
    auto code=world.run(argv[1]);
    std::printf("Elapsed %.4f s, %zu contacts and releases\n",
          std::chrono::duration<double>(std::chrono::steady_clock::now()-begin).count(),world.sounds.size());
    return code;
}
