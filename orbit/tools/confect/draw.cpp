#include "gel.h"
struct Plunger {
    Parameters c;
    vector<Particle> packet;
    vector<Port> exits;
    vector<Node> cells;
    vector<int> updated;
    vector<F> stroke;
    ofstream path,trace,impacts;
    U zero{};
    int dz=0,dy=0,n=0,frame=0,slot=0;
    F y=0.f,rate=0.f,drag=0.f;
    F chamberGravity=1.f;
    ofstream passage;
    F feedback=.86f,guardWall=.56f,guardTop=.53f;
    static F room(F u){
        if(u<-1.5f)return 0.f;
        if(u<-.5f)return cube(1.5f+u)/6.f;
        if(u<.5f)return .5f+.75f*u-cube(u)/3.f;
        if(u<1.5f)return 1.f-cube(1.5f-u)/6.f;
        return 1.f;
    }
    double force=0.,floorF=0.,slide=0.,pump=0.,deform=0.,guard=0.,lost=0.,churn=0.,strain=0.;
    double maximum=0.,crossed=0.;F lowJ=0.f,highJ=0.f;
    vector<double> output;
    void init(string root){
        ifstream in(root+"/gummy.in");c.read(in);
        exits.resize(c.num);output.resize(c.num);
        for(auto &p:exits){F x,z;in>>x>>z>>p.radius;p.center=vec(x,0,z);}
        passage.open(root+"/flow.dat");
        if(auto s=getenv("CHAMBER"))chamberGravity=atof(s);
        if(auto s=getenv("FEEDBACK"))feedback=atof(s);
        if(auto s=getenv("FACE"))guardWall=atof(s);
        if(auto s=getenv("UPPER"))guardTop=atof(s);
        packet.resize(c.count);
        for(auto& p:packet)p.read(in,c);
        stroke.resize(c.frames);for(auto& h:stroke)in>>h;
        assert(in.good());
        cells.resize(c.limit);updated.reserve(17000);
        zero=vec(-c.grid/2*c.h,-3.f*c.h,-c.grid/2*c.h);
        dz=c.grid;dy=dz*dz;
        path.open(root+"/gel.bin",ios::binary);
        trace.open(root+"/head.dat");impacts.open(root+"/tips.dat");
        trace.precision(9);impacts.precision(8);
    }
    inline Boundary support(U p){
        Boundary b;
        F top=p[1]-c.plate,bot=-top-c.thick;
        F step=max(top,bot);
        if(bot>c.thick||top>c.thick){
            if(bot>0.f){b.gap(vec(0,1,0),p[1]);return b;}
            b.gap(-unit(flat(p)),c.rad-norm(flat(p)));return b;
        }
        F d=-1.e6f;U normal{};
        for(int i=0;i<c.num;i++){
            U w=exits[i].center-flat(p);
            F l=norm(w),r=exits[i].radius-l;
            if(r>d){d=r;normal=w*(1.f/l);b.port=i;}
        }
        U side=vec(0,top>=bot?1.f:-1.f,0);
        if(step>0&&d>0){
            U w=d*normal+step*side;
            b.gap(unit(w),norm(w));
        }else if(step>d)b.gap(side,step);
        else b.gap(normal,d);
        if(top>-.54f*c.thick)b.gap(-unit(flat(p)),c.rad-norm(flat(p)));
        return b;
    }
    inline void stencil(U p,U& rel,U* w,int& index)const{
        U grid=(p-zero)*c.inv;
        int x=int(grid[0]-.5f),u=int(grid[1]-.5f),z=int(grid[2]-.5f);
        if(x<0||x>c.grid-3||z<0||z>c.grid-3||u<0||u>c.height-3){
            fprintf(stderr,"bounds %.2f %.2f %.2f frame %d\n",p[0],p[1],p[2],frame);exit(3);
        }
        index=x+u*dy+z*dz;
        rel=grid-vec(x,u,z);
        U b=1.5f-rel,w0=rel-.5f;
        w[0]=b*b*.5f;w[2]=w0*w0*.5f;w[1]=1.f-(w[0]+w[2]);
    }
    void scatter(){
        for(int i:updated)cells[i].mom=U{};
        updated.clear();
        const F invD=4.f*c.inv*c.inv;
        for(auto& p:packet){
            U r,w[3];int t;stencil(p.p,r,w,t);
            Matrix push=p.stress(c);
            lowJ=min(lowJ,p.logJ);highJ=max(highJ,p.logJ);
            deform+=p.heat*p.vol;
            Matrix a=(p.C*p.mass-push*(c.dt*invD))*c.h;
            U u=p.mass*p.v-a.apply(r);
            u[3]=p.mass;
            for(int j=0;j<3;j++)for(int k=0;k<3;k++){
                F wyz=w[j][1]*w[k][2];
                U corner=u+a.y*F(j)+a.z*F(k);
                int at=t+j*dy+k*dz;
                for(int i=0;i<3;i++){
                    int id=at+i;
                    auto& node=cells[id];
                    if(node.mom[3]==0.f&&w[i][0]*wyz>0.f){
                        updated.push_back(id);
                        if(!node.known){
                            node.known=true;
                            node.position=zero+(vec(id%dz,id/dy,(id/dz)%dz))*c.h;
                            node.wall=support(node.position);
                        }
                    }
                    node.mom+=w[i][0]*wyz*(corner+a.x*F(i));
                }
            }
        }
    }
    inline F collision(U& v,U normal,F height,F mu,F compliance,F nd,double& loss,F mass){
        if(height>compliance)return 0.f;
        F vn=dot(normal,v),approach=nd-vn;
        if(approach<=0.f)return 0.f;
        U vt=v-vn*normal;
        F speed=norm(vt);
        F friction=min(speed,mu*approach);
        loss+=friction*speed*mass;
        v+=normal*approach-(friction/speed)*vt;
        return approach;
    }
    void project(){
        for(int i:updated){
            Node& node=cells[i];U v=node.mom;F mass=v[3];
            if(mass<1.e-10f){node.mom=U{};continue;}
            v*=1.f/mass;v[1]-=c.gravity*c.dt*(node.position[1]>c.plate-c.thick?chamberGravity:1.f);v[3]=0.f;
            auto& wall=node.wall;
            F w=wall.d;
            U p=node.position;
            const bool bed=p[1]<c.plate-c.thick-2*c.h;
            F coef=bed?c.friction:((wall.port!=-1&&p[1]<c.plate+c.h)?c.lub:c.wall);
            F J=collision(v,wall.n,w,coef,guardWall*c.h,0.f,slide,mass)*mass;
            if(bed)floorF+=J;
            if(p[1]>c.plate){
                F D=y-p[1];
                F load=collision(v,vec(0,-1,0),D,c.grip,guardTop*c.h,-rate,pump,mass)*mass;
                force+=load;
            }
            // Unresolved boundary nodes with tiny mass cannot transport
            // more than one grid cell in a substep.
            F speed=dot(v,v),hi=c.h/c.dt*.571f;
            if(speed>hi*hi)v*=hi/sqrtf(speed);
            // Convolution of a half-space and the quadratic shape.
            // Correct the capacity of boundary cells instead of losing
            // material when a point is projected off an immersed wall.
            F fraction=room(w*c.inv);
            if(p[1]>c.plate)fraction*=room((y-p[1])*c.inv);
            F rho=mass*cube(c.inv)/max(.189f,fraction);
            v[3]=limit(rho-1.023f,0.f,1.37f);
            node.mom=v;
        }
    }
    inline void seal(Particle& p,U n,F d,F nd=0.f){
        if(d>=0.f)return;
        p.p-=n*d;
        F v=dot(p.v,n);
        if(v<nd)p.v+=n*(nd-v);
        guard+=-d*p.vol;
    }
    void gather(){
        for(auto& p:packet){
            U r,w[3];int idx;stencil(p.p,r,w,idx);
            U sum{};Matrix m;
            for(int j=0;j<3;j++)for(int k=0;k<3;k++){
                F f=w[j][1]*w[k][2];
                int base=idx+j*dy+k*dz;
                U a=cells[base].mom*(f*w[0][0]),b=cells[base+1].mom*(f*w[1][0]),d=cells[base+2].mom*(f*w[2][0]);
                U local=a+b+d;
                sum+=local;
                m.x+=b+d*2.f;
                m.y+=F(j)*local;
                m.z+=F(k)*local;
            }
            m.outer(-sum,r);
            m.x[3]=m.y[3]=m.z[3]=0.f;
            p.C=m*(4.f*c.inv*c.spin);
            p.logJ=min(p.logJ,-feedback*sum[3]);
            sum[3]=0.f;
            U old=p.p;
            p.v=sum;p.v[3]=0.f;
            p.p+=sum*c.dt;
            F h=p.p[1]-c.plate;
            if(h>-c.thick-c.h){
                if(h>0.f&&p.p[1]>y+c.dt*rate-.103f*c.h)seal(p,vec(0,-1,0),y+c.dt*rate-p.p[1]-.103f*c.h,-rate);
                F r=dot(flat(p.p),flat(p.p));
                if(h>-.5f*c.thick&&r>sq(c.rad-.72f*c.h)){
                    F a=sqrtf(r);seal(p,-flat(p.p)/a,c.rad-a-.117f*c.h);
                }
                if(h<1.3f*c.h){
                    auto b=support(p.p);
                    if(b.d<.117f*c.h)seal(p,b.n,b.d-.117f*c.h);
                    if(h<0.f&&p.port<0)p.port=b.port;
                    if(h>0&&p.port>=0&&p.passed<0)p.port=-1;
                }
            }
            if(p.p[1]<.31f*c.h)seal(p,vec(0,1,0),p.p[1]-.31f*c.h);
            if(p.p[1]<c.plate-c.thick-.005f*c.h&&p.passed<0){
                assert(p.port>=0);
                p.passed=slot;output[p.port]+=p.vol;crossed+=p.vol;
                auto &port=exits[p.port];
                passage<<slot*c.dt<<" "<<p.port<<" "<<(p.p[0]-port.center[0])/port.radius<<" "<<(p.p[2]-port.center[2])/port.radius
                       <<" "<<p.vol<<" "<<p.material<<" "<<p.family<<" "<<p.plastic<<" "<<-p.v[1]<<" "<<(&p-packet.data())<<"\n";
            }
            if(old[1]>.691f*c.h&&p.p[1]<=.691f*c.h&&p.v[1]<-57.f){
                impacts<<slot*c.dt<<" "<<p.p[0]<<" "<<p.p[2]<<" "<<-p.v[1]<<" "<<p.family<<" "<<p.vol<<"\n";
            }
            maximum=max(maximum,double(dot(sum,sum)));
            strain+=p.vol*max(p.plastic-1.f,0.f);
            if(!std::isfinite(p.p[1])){fprintf(stderr,"unstable frame %d\n",frame);exit(2);}
        }
    }
    void outputFrame(){
        double emerged=0,below=1.e5,surface=0,V=0,drift=0;
        int j=0;
        for(auto& p:packet){
            F raw[]={p.p[0],p.p[1],p.p[2],p.plastic,p.logJ};
            path.write((char*)raw,sizeof(raw));
            if(p.p[1]<c.plate-c.thick)emerged+=p.vol;
            below=min(below,double(p.p[1]));
            surface=max(surface,double(p.p[1]));
            V+=p.vol;
            drift+=p.vol*p.logJ;
            j++;
        }
        F weight=c.fps*c.forceUnit;
        trace<<frame<<" "<<stroke[frame]<<" "<<force*weight<<" "<<floorF*weight<<" "<<slide*weight<<" "<<pump*weight<<" "<<deform*c.fps<<" "
             <<crossed<<" "<<emerged<<" "<<below<<" "<<surface<<" "<<guard/V<<" "<<sqrt(maximum)<<" "<<updated.size()<<" "
             <<drift/V<<" "<<lowJ<<" "<<highJ;
        for(double q:output)trace<<" "<<q;
        trace<<"\n";
        if(frame%(c.fps/4)==0){
            printf("%d gap %.2f load %.2f V %.2f%% low %.3f top %.3f dx %.4f vmax %.1f mean V %.3f [%.3f, %.3f] n %lu\n",
                frame,stroke[frame],force*weight,emerged/V*100.,below,surface,guard/V,sqrt(maximum),drift/V,lowJ,highJ,updated.size());
            fflush(stdout);trace.flush();
        }
        lowJ=highJ=0.f;force=floorF=slide=pump=deform=maximum=guard=strain=0.;
    }
    void run(){
        auto start=chrono::steady_clock::now();
        for(frame=0;frame<c.frames;frame++){
            if(frame>0){
                F a=stroke[frame-1],b=stroke[frame];
                rate=(b-a)*c.fps;
                for(int k=0;k<c.sub;++k){
                    y=a+(b-a)*k/c.sub;
                    scatter();project();gather();
                    slot++;
                }
            }
            outputFrame();
        }
        printf("%.2f sec\n",chrono::duration<double>(chrono::steady_clock::now()-start).count());
    }
};
int main(int argc,char**argv){
    assert(argc==2);
    Plunger a;a.init(argv[1]);a.run();
}
