#include "../confect/gel.h"
// Multi-velocity material point method. The transfer stencil is the same
// quadratic B spline for each field. Adjacent sticks exchange momentum only
// at closing contact. Units g, mm, s, N, MPa. The quasi-static time scale of
// the solve is changed through inertia rather than loosening the material.
struct Settings{
    F hard=.0f;
    F h,dt,gain,dx,inv,bulk,shear,yield,pull,rho,scale,gravity,drag,visc,beta,mu,slip,die,spread,judge,face,gloss,compact;
    int size,nskin,channels,frames,hz,sub,sample;
    void load(ifstream& f){
        f>>size>>nskin>>channels>>frames>>hz>>sub>>h>>bulk>>shear>>yield>>pull>>rho>>scale>>gravity>>drag>>visc>>beta>>mu>>slip>>die>>spread>>judge>>face>>gloss>>compact>>sample;
        assert(f.good()&&size>0&&channels>1&&sample>0&&nskin<=size);
        if(auto e=getenv("HARDEN"))hard=atof(e);
        dt=1.f/(hz*sub);gain=1.e-6f*rho*scale;
        inv=1.f/h;dx=cube(h);
        F cfl=dt*sqrtf((bulk+1.3333f*shear)/gain)*inv;
        printf("CFL %.3f dt %.4f ms pitch %.2f n %d\n",cfl,dt*1000,h,size);
        assert(cfl<.574f);
        bulk/=gain;shear/=gain;yield/=gain;pull/=gain;
        visc*=h*sqrtf(shear)*.037f;
    }
};
struct Bead{
    U p{},v{};
    Matrix B,S;
    F volume=0.f,logJ=0.f,eps=0.f,flow=0.f,strength=1.f;
    int id=-1,index[27];
    void read(ifstream& f){
        F x,y,z;int color;
        f>>x>>y>>z>>volume>>color>>id;
        p=vec(x,y,z);assert(volume>0.f);
        strength=1.f+.119f*cosf(17.217f*color+.71f)+.023f*cosf(3.134f*id);
    }
    inline Matrix stress(const Settings& opt){
        // Jaumann rate, radial return in shear and bounded tension under
        // unloading. Saturating hardening for compacted pigment.
        F dt=opt.dt;
        F k=B.tr();
        logJ=limit(logJ+dt*k,-.661f,.216f);
        Matrix D=((B+B.t())*.5f).dev();
        Matrix spin=(B-B.t())*(.5f*dt);
        Matrix trial=(S+spin*S-S*spin+D*(dt*2.f*opt.shear)).dev();
        F eq=sqrtf(1.5f*trial.inner()+1.e-7f);
        F q=opt.yield*strength*(1.f+.271f*eps/(eps+.731f)+opt.hard*sat((eps-1.36f)*.398f));
        F inc=max(0.f,(eq-q)*(.333333f/opt.shear));
        eps+=inc;
        S=trial*(min(1.f,q/eq)*(1.f-.035f*dt));
        F pressure=opt.bulk*logJ*(1.f-.72f*logJ);
        if(pressure>opt.pull){pressure=opt.pull;logJ=opt.pull/opt.bulk;}
        flow=inc*q*opt.gain*volume;
        F visc=opt.visc*(1.f+opt.hard*sat((eps-1.829f)*.83f))/sqrtf(1.f+.0017f*D.inner());
        F J=1.f+logJ*(1.f+.5f*logJ);
        return (S+D*(2.f*visc)).plus(pressure+k*visc)*(J*volume);
    }
};
struct Field{
    U v{},cen{};
    int id=0,prev=-1;
    F inv=0.f,mass=0.f;
};
struct Pair{
    U n{},slip{};
    F denom,bias,push,force=0;
    int a,b;
};
struct Cell{int head=-1;};
struct Solve{
    Settings c;
    vector<Bead> p;
    vector<Field> q;
    vector<Pair> pairs;
    vector<Cell> cells;
    vector<int> active,edge,outer;
    vector<F> gaps,spin;
    F omega=0,grip=0;
    double torque=0;
    vector<U> skin;
    struct Face {int i,j,k;};
    vector<Face> triangles;vector<double> rest;
    F correctionRate=.069f,settle=143.f;
    int dz=0,dy=0,ny=0,frame=0;
    U base{};
    F y=0,speed=0;
    ofstream state,trace,sound;
    struct Patch{double x=0,z=0,work=0,sliding=0,joint=0,load=0,base=0;};
    vector<Patch> patches,increment;
    ofstream pressure,releaseTrace,releasePath;
    double W=0,loss=0,friction=0,down=0,support=0,maximum=0,meanJ=0,mass=0,seal=0,hi=0;
    void init(string root){
        ifstream in(root+"/stock.in");c.load(in);
        dz=2*int(211*c.inv+5);dy=dz*dz;ny=int(76*c.inv+12);
        base=vec(-dz/2.f,-6.f,-dz/2.f)*c.h;
        p.resize(c.size);outer.resize(c.nskin);skin.resize(c.nskin);
        for(auto& b:p){b.read(in);mass+=b.volume;}
        for(auto& id:outer)in>>id;
        gaps.resize(c.frames);for(auto& x:gaps)in>>x;
        int n;in>>n;assert(in.good()&&n>0);
        triangles.resize(n);for(auto& t:triangles)in>>t.i>>t.j>>t.k;
        spin.resize(c.frames);for(auto& a:spin)in>>a;
        assert(in.good());grip=c.mu;
        meshLoad(in);
        if(auto* force=getenv("GRIP"))grip=atof(force);
        rest.resize(c.channels);
        if(auto* force=getenv("VOLUME"))correctionRate=atof(force);
        if(auto* damp=getenv("SETTLE"))settle=atof(damp);
        cells.resize(dy*ny);active.reserve(94000);
        q.reserve(190000);pairs.reserve(31000);edge.reserve(46000);
        patches.resize(c.channels);increment.resize(c.channels);
        pressure.open(root+"/excite.bin",ios::binary);
        if(getenv("RETURNS")){
            releaseTrace.open(root+"/return.dat");releaseTrace.precision(9);
            releasePath.open(root+"/return.bin",ios::binary);
        }
        state.open(root+"/skin.bin",ios::binary);trace.open(root+"/stack.dat");sound.open(root+"/patches.dat");
        trace.precision(10);sound.precision(8);
    }
    inline int stencil(U x,U& r,U* b){
        U t=(x-base)*c.inv;
        int i=int(t[0]-.5f),j=int(t[1]-.5f),k=int(t[2]-.5f);
        if(i<0||i>dz-3||k<0||k>dz-3||j<0||j>ny-3){
            fprintf(stderr,"outside (%.2f %.2f %.2f) %d\n",x[0],x[1],x[2],frame);exit(3);
        }
        r=t-vec(i,j,k);
        U l=1.5f-r,h=r-.5f;
        b[0]=l*l*.5f;b[2]=h*h*.5f;b[1]=1.f-b[0]-b[2];
        return i+j*dy+k*dz;
    }
    inline int entry(int index,int id){
        Cell& cell=cells[index];
        if(cell.head<0||q[cell.head].id!=id){
            if(cell.head<0)active.push_back(index);
            int i=(int)q.size();
            q.push_back({{}, {}, id,cell.head});
            cell.head=i;
        }
        return cell.head;
    }

    void constrain(){
        // Integrated volume in material coordinates and the divergence
        // from a sampled grid drift apart on free surfaces. Match the
        // mean dilatation of each body to its closed boundary integral.
        int N=c.nskin/c.channels;
        const int K=c.size/c.channels;
        for(int j=0;j<c.channels;j++){
            double value=0,integral=0,V=0;
            int* map=outer.data()+N*j;
            U center=p[map[N/2]].p;
            for(auto& it:triangles){
                U a=p[map[it.i]].p-center,b=p[map[it.j]].p-center,d=p[map[it.k]].p-center;
                value+=a[0]*(b[1]*d[2]-b[2]*d[1])+a[1]*(b[2]*d[0]-b[0]*d[2])+a[2]*(b[0]*d[1]-b[1]*d[0]);
            }
            if(!frame)rest[j]=value;
            for(int i=K*j;i<K*(j+1);i++){
                auto& b=p[i];
                integral+=b.volume*double(b.logJ);V+=b.volume;
            }
            F target=log(max(.01,value/rest[j]));
            F correction=limit((target-integral/V)*correctionRate,-.0006f,.0006f);
            for(int i=K*j;i<K*(j+1);i++)p[i].logJ+=correction;
        }
    }
    void scatter(){
        for(int i:active)cells[i].head=-1;
        active.clear();q.clear();
        const F invD=4.f*c.inv*c.inv;
        for(auto& b:p){
            U r,w[3];int at=stencil(b.p,r,w);
            Matrix S=b.stress(c);
            W+=b.flow;
            Patch& d=patches[b.id];
            d.x+=b.flow*b.p[0];d.z+=b.flow*b.p[2];d.work+=b.flow;
            Matrix a=(b.B*b.volume-S*(c.dt*invD))*c.h;
            U v=b.v*b.volume-a.apply(r);v[3]=b.volume;
            for(int j=0;j<3;j++)for(int k=0;k<3;k++){
                F f=w[j][1]*w[k][2];
                int t=at+j*dy+k*dz;
                U u=v+a.y*F(j)+a.z*F(k);
                for(int i=0;i<3;i++){
                    int ix=entry(t+i,b.id);b.index[j*9+k*3+i]=ix;
                    auto& h=q[ix];
                    F s=f*w[i][0];
                    h.v+=(u+a.x*F(i))*s;
                    h.cen+=b.p*(s*b.volume);
                }
            }
        }
    }
#include "contact.h"
#include "skin.h"
    void gather(){
        F atten=1.f/(1.f+c.dt*(c.drag+(speed>0.f?settle:0.f)));
        for(auto& b:p){
            U r,w[3];stencil(b.p,r,w);
            Matrix m;U vel{};
            for(int j=0;j<3;j++)for(int k=0;k<3;k++){
                F f=w[j][1]*w[k][2];
                int* id=b.index+j*9+k*3;
                U a=q[id[0]].v*(f*w[0][0]),l=q[id[1]].v*(f*w[1][0]),d=q[id[2]].v*(f*w[2][0]);
                U all=a+l+d;
                vel+=all;
                m.x+=l+d*2.f;m.y+=F(j)*all;m.z+=F(k)*all;
            }
            m.outer(-vel,r);m.x[3]=m.y[3]=m.z[3]=0.f;
            b.B=m*(c.beta*4.f*c.inv);
            if(vel[3]>.001f&&c.compact>0.f)b.logJ=min(b.logJ,-c.compact*vel[3]);
            vel[3]=0.f;
            b.v=vel*atten;
            b.p+=c.dt*b.v;
            F gap=y+speed*c.dt;
            if(b.p[1]<0.f){
                seal-=b.p[1]*b.volume;b.p[1]=0.f;b.v[1]=max(b.v[1],0.f);
            }
            if(b.p[1]>gap&&dot(flat(b.p),flat(b.p))<sq(c.die)){
                F r=norm(flat(b.p));
                if(c.die-r<b.p[1]-gap){
                    seal+=(c.die-r)*b.volume;U n=flat(b.p)/r;
                    b.p+=(c.die-r)*n;b.v-=min(0.f,dot(b.v,n))*n;
                }else{
                    seal+=(b.p[1]-gap)*b.volume;b.p[1]=gap;b.v[1]=min(speed,b.v[1]);
                }
            }
            maximum=max(maximum,double(dot(b.v,b.v)));
            if(!isfinite(b.p[0]))exit(4);
        }
    }
    void listen(){
        F amp=c.gain/c.dt;
        for(int i=0;i<c.channels;i++){
            auto& a=patches[i];auto& b=increment[i];
            double shift=1./std::max(1.e-11,a.work-b.work);
            F z[]={F((a.x-b.x)*shift),F((a.z-b.z)*shift),F((a.work-b.work)/c.dt),F((a.sliding-b.sliding)*amp),
                    F((a.joint-b.joint)*amp),F((a.load-b.load)*amp),F((a.base-b.base)*amp)};
            b=a;
            pressure.write((char*)z,sizeof(z));
        }
    }
    void output(){
        if(frame%c.sample==0||frame==c.frames-1){
            int k=0;
            for(int i:outer){
                auto& b=p[i];U point=b.p;point[3]=b.eps;
                skin[k++]=point;
            }
            state.write((char*)skin.data(),skin.size()*sizeof(U));
        }
        F h=0,r=0,l=1.e4f,plastic=0.f;
        for(auto& b:p){
            r=max(r,norm(flat(b.p)));h=max(h,b.p[1]);l=min(l,b.p[1]);
            meanJ+=b.volume*double(b.logJ);
            plastic=max(plastic,b.eps);
        }
        F scale=c.hz*c.gain;
        trace<<frame<<" "<<gaps[frame]<<" "<<down*scale<<" "<<support*scale<<" "<<loss*scale<<" "<<friction*scale
            <<" "<<W*c.hz<<" "<<r<<" "<<l<<" "<<h<<" "<<seal/mass<<" "<<sqrt(maximum)<<" "<<meanJ/mass<<" "<<plastic<<" "<<torque*scale<<" "<<spin[frame]<<" "<<omega<<" "<<stretchLoss*scale<<"\n";
        for(auto& v:increment)v={};
        for(auto& p:patches){
            sound<<frame<<" "<<p.x/max(p.work,1.e-9)<<" "<<p.z/max(p.work,1.e-9)<<" "<<p.work*c.hz<<" "<<p.joint*scale<<" "
                <<p.sliding*scale<<" "<<p.load*scale<<" "<<p.base*scale<<"\n";
            p={};
        }
        if(frame%30==0||frame==c.frames-1){
            printf("%d %.2f F %.1f foot %.1f radius %.1f maxY %.2f low %.3f J %.4f seal %.3f max speed %.2f eps %.3f %zu %zu\n",
                    frame,gaps[frame],down*scale,support*scale,r,h,l,meanJ/mass,seal/mass,sqrt(maximum),plastic,active.size(),list.size());
            fflush(stdout);trace.flush();state.flush();sound.flush();
        }
        stretchLoss=torque=maximum=meanJ=down=loss=friction=W=support=seal=0;
    }
#include "return.h"
    void run(){
        auto start=chrono::steady_clock::now();
        for(frame=0;frame<c.frames;frame++){
            if(frame){
                omega=(spin[frame]-spin[frame-1])*c.hz;
                speed=(gaps[frame]-gaps[frame-1])*c.hz;
                for(int i=0;i<c.sub;i++){
                    y=gaps[frame-1]+c.dt*i*speed;
                    scatter();prepare();project();gather();
                    if(stiff>0.f)regularize(window);
                    listen();
                }
            }
            constrain();output();branch();
        }
        printf("%.2fs\n",chrono::duration<double>(chrono::steady_clock::now()-start).count());
    }
};
int main(int argc,char**argv){Solve solve;solve.init(argv[1]);solve.run();}
