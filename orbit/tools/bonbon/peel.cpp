#include "syrup.h"
struct Candy{
    Options op;
    vector<Point> state;
    vector<Element> elements;
    vector<Tri> surface;
    vector<Join> seam;
    vector<Contact> contacts;
    vector<F> stroke;
    Cells grid;Syrup jam;
    ofstream pose,trace,damage,events;
    F time=0.f,yield=.534f;
    int frame=0,opened=0,step=0,nb=0;
    double force=0.,bottom=0.,friction=0.,rms=0.,film=0.,heat=0.,motion=0.,peaks=0.;
    F peakSpeed=0.f,minJ=1.f,maxJ=1.f,maxPressure=0.f,maxStress=0.f;
    void init(const string& base){
        ifstream in(base+"/ball.in");
        op.read(in);
        if(auto q=getenv("THRESHOLD"))yield=atof(q);
        state.resize(op.count+op.juice);
        Point* p=state.data();
        for(int i=0;i<op.count;i++)p[i].read(in);
        elements.resize(op.tets);
        for(auto& e:elements)e.input(in,p,op);
        surface.resize(op.facets);
        for(auto& f:surface){
            f.read(in);
            for(int j:{f.a,f.b,f.c})p[j].patch|=1<<f.side;
        }
        nb=op.stitches/op.bodies;
        seam.resize(op.stitches);
        for(int i=0;i<op.stitches;i++)seam[i].input(in,i,p,op.radial);
        for(int i=0;i<op.stitches;i++){
            auto& s=seam[i];int j=i-s.j;
            s.reference(p,seam[j+(s.j+nb-1)%nb],seam[j+(s.j+1)%nb],op.radial);
        }
        for(int i=op.count;i<int(state.size());i++){
            p[i].read(in);p[i].m=.001241f*.70710678f*cube(op.pitch)*op.massScale;p[i].fluid=true;
        }
        for(auto &q:state){assert(q.m>0);q.w=1.f/q.m;}
        stroke.resize(op.frames);for(auto& y:stroke)in>>y;
        assert(in.good());
        jam.init(op);
        pose.open(base+"/poses.bin",ios::binary);
        damage.open(base+"/bond.bin",ios::binary);
        trace.open(base+"/trace.dat");trace.precision(9);
        events.open(base+"/events.dat");events.precision(9);
    }
    void press(F height,bool last){
        for(auto& p:state){
            F radius=p.fluid?op.pitch*.502f:0.f;
            F upward=radius-p.x[1];
            F downward=p.x[1]+radius-height;
            if(upward<=0.f&&downward<=0.f)continue;
            bool bed=upward>0.f;F shift=bed?upward:-downward;
            if(!bed&&dot(flat(p.x),flat(p.x))>sq(op.die-radius))continue;
            if(bed)bottom+=p.m*shift;else force-=p.m*shift;
            F mu=p.fluid?.47f*op.mu:op.mu;
            V d=flat(p.x-p.old);
            F ds=norm(d),slip=min(ds,mu*abs(shift));
            p.x-=slip/ds*d;p.x[1]+=shift;
            friction+=slip*ds*p.m;
            if(last&&p.fluid&&p.velocity[1]<-83.f&&bed&&p.old[1]>radius+.016f){
                events<<time<<" "<<1<<" "<<p.x[0]<<" "<<p.x[1]<<" "<<p.x[2]<<" "<<-p.velocity[1]<<" "<<p.m<<"\n";
            }
        }
    }
    void tear(Point* p){
        for(auto& s:seam){
            if(s.broken)continue;
            int start=(&s-seam.data())-s.j;
            auto& before=seam[start+(s.j+nb-1)%nb];auto& after=seam[start+(s.j+1)%nb];
            V x=p[after.a[0]].x+p[after.b[0]].x-p[before.a[0]].x-p[before.b[0]].x;
            V y=p[s.a[op.radial-1]].x-p[s.a[0]].x;
            V normal=unit(cross(x,y));
            F opening=dot(s.push,normal);
            F tangential=dot(s.push,s.push)-opening*opening;
            F traction=sqrtf(sq(max(0.f,opening))+.17f*max(0.f,tangential))*op.impulse/s.area;
            F alpha=op.dt/(op.dt+.0034f);
            s.previous+=alpha*(traction-s.previous);
            F stress=s.previous;
            maxStress=max(maxStress,stress);
            F amplify=1.f+1.23f*(before.broken+after.broken)+.22f*(before.damage+after.damage);
            F drive=stress*amplify/s.limitStress;
            F trial=max(0.f,drive-.811f);
            s.damage=min(1.f,s.damage+op.dt*min(600.f,76.f*trial*(.413f+trial)));
            if(s.damage>=1.f){
                s.broken=true;opened++;
                V loc=p[s.a[op.radial-1]].x;
                events<<time<<" "<<0<<" "<<loc[0]<<" "<<loc[1]<<" "<<loc[2]<<" "<<stress<<" "<<s.area<<"\n";
            }
        }
    }
    void tick(F height){
        Point* p=state.data();F dt=op.dt;
        time=dt*(++step);
        for(auto &w:state){
            w.smooth=V{};
            w.old=w.x;
            w.velocity*=1.f-dt*op.loss;
            w.velocity[1]-=9810.f*op.gravity*dt;
        }
        grid.init(p,state.size(),jam.h);
        jam.connect(grid,p);
        for(int i=0;i<op.count;i++)if(p[i].patch)grid.add(p,i);
        findFaces(grid,surface,p,op,opened>0,contacts);
        for(auto& w:state)w.x+=dt*(w.velocity+w.smooth);
        for(auto& e:elements)e.ls=e.lb=e.barrier=0.f;
        for(auto& s:seam)s.push=V{};
        F ratio=op.G/op.lambda;
        F solid=.000001241f/(dt*dt*.081f*1.e6f)*op.massScale;
        F compliance=.038f/(op.pitch*op.pitch*op.hard)+solid;
        for(int k=0;k<op.iters;k++){
            bool last=k==op.iters-1;
            if(k&1){
                for(auto it=elements.rbegin();it!=elements.rend();it++)it->solve(p,ratio);
            }else for(auto& e:elements)e.solve(p,ratio);
            jam.solve(p,compliance,last);
            for(auto& c:contacts)c.step(p,last||k%2==1);
            for(auto& s:seam)s.weld(p,op.radial);
            press(height,last);
        }
        tear(p);
        if(op.plastic>0.f&&step%4==0)for(auto& e:elements)e.creep(p,dt*4.f*op.plastic,yield);
        for(auto& c:contacts){
            F load=c.L*op.impulse;
            if(p[c.i].fluid)film+=load;
            else heat+=load;
        }
        for(auto& w:state){
            V v=(w.x-w.old)/dt;
            rms+=w.m*dot(v-w.velocity,v-w.velocity);
            w.velocity=v;
            F r2=dot(v,v);
            if(r2>sq(3837.f))w.velocity*=3837.f/sqrtf(r2);
            if(w.fluid){
                motion+=w.m*r2;
                peakSpeed=max(peakSpeed,r2);
            }
        }
    }
    void write(){
        auto* p=state.data();
        F maxGap=0.f;double V=0.,u=0.;
        for(auto& e:elements){
            Matrix D=e.deformation(p);
            F det=e.set*dot(D.x,cross(D.y,D.z));
            V+=det*e.vol;u+=e.vol;minJ=min(minJ,det);maxJ=max(maxJ,det);
        }
        for(auto& s:seam){
            F w=s.width(p,op.radial);maxGap=max(maxGap,w);
            F v[]={s.previous,s.damage,w};
            damage.write((char*)v,sizeof(v));
        }
        F range=0.f;
        for(auto& q:state){
            pose.write((char*)&q.x,12);
            if(q.fluid)range=max(range,norm(flat(q.x)));
        }
        int N=op.steps;
        trace<<frame<<" "<<stroke[frame]<<" "<<force*op.unitLoad<<" "<<bottom*op.unitLoad
            <<" "<<friction*op.impulse*op.fps<<" "<<rms*1.e-6f*op.fps
            <<" "<<film/N<<" "<<heat/N<<" "<<jam.rubbing*1.e-6f*p[op.count].m*op.fps
            <<" "<<jam.clumps*op.fps<<" "<<jam.density/(N*op.juice)<<" "<<motion*1.e-6f/N
            <<" "<<sqrt(peakSpeed)<<" "<<maxStress<<" "<<opened<<" "<<maxGap<<" "<<range
            <<" "<<V/u<<" "<<minJ<<" "<<maxJ<<"\n";
        if(frame%(op.fps/6)==0||frame+1==op.frames){
            printf("%4d gap %5.2f F %6.2f V %5.3f [%5.2f,%4.2f] syrup drho %.3f v%5.0f R%5.1f seam %6.3f kPa %2d open %5.2f\n",frame,stroke[frame],force*op.unitLoad,V/u,minJ,maxJ,jam.density/(N*op.juice),sqrt(peakSpeed),range,1000.f*maxStress,opened,maxGap);
            fflush(stdout);trace.flush();damage.flush();pose.flush();
        }
        force=bottom=friction=rms=film=heat=motion=peaks=0.;
        jam.rubbing=jam.clumps=jam.density=0.;
        minJ=maxJ=1.f;maxPressure=peakSpeed=maxStress=0.f;
    }
    void run(){
        auto start=chrono::steady_clock::now();
        for(frame=0;frame<op.frames;frame++){
            if(frame)for(int j=1;j<=op.steps;j++){
                F y=stroke[frame-1]+(stroke[frame]-stroke[frame-1])*F(j)/op.steps;
                tick(y);
            }
            write();
        }
        printf("%.2f sec\n",chrono::duration<double>(chrono::steady_clock::now()-start).count());
    }
};
int main(int argc,char** argv){
    assert(argc==2);Candy c;c.init(argv[1]);c.run();
}
