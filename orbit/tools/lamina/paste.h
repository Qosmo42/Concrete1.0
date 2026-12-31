#pragma once
// Viscoplastic inclusions for thin breakable shells. Equal-volume finite
// grains have a compressible normal core, friction-limited tangential drag
// and a short cohesive branch that ruptures in tension. Reactions on the
// cocoa shell enter the same condensed system as platen reactions.
#include "islands.h"
#include <string>
using std::vector;

struct Paste {
    struct Grain {V p,v;Real r,im;int cup;};
    vector<Grain> grains;
    struct Pair {
        Grain *a,*b;
        V n,tan;
        Real sep,load,regular,bias,inv,lim,fric,slide;
        void integrate(){
            V v=a->v-b->v;
            Real vn=dot(n,v);
            Real q=max(-lim-load,-inv*(vn+bias+regular*load));
            load+=q;
            V s=tan-(v-n*vn)*slide;
            Real top=fric*(load+lim)+lim*.94;
            Real w=sq(s);
            if(w>top*top)s=s*(top/sqrt(w));
            V j=n*q+s-tan;
            tan=s;a->v+=j*a->im;b->v-=j*b->im;
        }
    };
    struct Edge{
        Grain* a;
        const Member* body;
        V n,r,tan,fn;
        Real sep,load,regular,bias,inv,lim,fric,slide;
        void integrate(){
            V v=a->v-body->speed(r);
            Real vn=dot(n,v);
            Real q=max(-lim-load,-inv*(vn+bias+regular*load));
            if(!q&&!load)return;
            load+=q;v+=fn*q;
            V s=tan-(v-n*dot(v,n))*slide;
            Real top=fric*(load+lim)+lim*1.37;
            Real w=sq(s);
            if(w>top*top)s=s*(top/sqrt(w));
            V j=n*q+s-tan;
            tan=s;a->v+=j*a->im;
            body->add(-j,r);
        }
    };
    vector<Pair> links;
    vector<Edge> boundary;
    // Compact linked lists. The maximum cell occupancy stays small at
    // all packing fractions. Wider solid queries use an exact AABB test.
    int nb=0,iterations=0;
    static constexpr int width=128,height=48;
    vector<int> head,next,visited,slot;
    Real rad=0,span=0,cell=0,dt=0,stiff=0,mu=0,adhesion=0,drag=0,loss=0,pore=0;
    Real pressure=0,strain=0,slip=0,separation=0,toolLoad=0;
    std::ofstream motion,work;
    void read(std::string path,Real step){
        std::ifstream f(path+"paste.in");dt=step;
        f>>nb>>stiff>>adhesion>>mu>>drag>>loss>>pore>>iterations;
        grains.resize(nb);
        for(auto& p:grains){
            Real m;f>>p.p>>p.r>>m>>p.cup;
            rad=max(rad,p.r);p.im=1./m;
        }
        assert(f.good()&&rad>0);
        span=rad*(1.+pore);
        cell=2.*span+.124;
        head.assign(width*height*width,-1);next.resize(nb);slot.resize(nb);
        visited.reserve(nb);
        links.reserve(nb*9);boundary.reserve(nb*3);
        motion.open(path+"paste.bin",std::ios::binary);
        work.open(path+"paste.dat");
    }
    int X(Real x){return std::max(1,std::min(width-2,int(x/cell+width*.5)));}
    int Y(Real y){return std::max(1,std::min(height-2,int(y/cell+4)));}
    int key(int x,int y,int z){return x+width*(z+width*y);}
    void pair(Grain &a,Grain &b){
        V r=a.p-b.p;
        Real rr=sq(r),d=a.r+b.r,rc=d+pore*rad;
        if(rr>rc*rc||rr<1.e-16)return;
        Real t=sqrt(rr),e=t-d;
        auto& c=links.emplace_back();
        c.a=&a;c.b=&b;c.n=r/t;c.sep=e;
        Real s=clamp(1.-max(0.,e)/(pore*rad),0.,1.);
        Real k=stiff*.5*d*1.e6;
        // The positive branch can carry a finite tension, but the tensile
        // traction goes to zero at loss of the bridge.
        c.lim=(a.cup==b.cup?1.:.35)*adhesion*dt*1.e6*a.r*b.r*s*s;
        c.fric=mu;
        c.regular=1./(k*dt*(dt+loss));
        c.bias=e/(dt+loss);
        c.inv=1./(a.im+b.im+c.regular);
        c.slide=.84/(a.im+b.im+1./(dt*drag*1.e6*a.r));
        c.load=0;
    }
    void addBound(Grain& p,const Member& body,V point,V normal,Real sep,bool steel){
        auto& c=boundary.emplace_back();
        c.a=&p;c.body=&body;c.n=normal;c.sep=sep;
        c.r=point-body.piece->position;
        Real s=clamp(1.-max(0.,sep)/(pore*rad),0.,1.);
        Real k=stiff*1.53*1.e6*p.r;
        c.lim=steel?0.:adhesion*dt*1.e6*p.r*p.r*1.71*s*s;
        c.fric=steel?mu*1.17:mu*1.82;
        c.regular=1./(k*dt*(dt+loss));
        c.bias=sep/(dt+loss);
        auto acc=[&](V n){return n*p.im+body.acceleration(c.r,n);};
        c.fn=acc(normal);
        c.inv=1./(dot(c.fn,normal)+c.regular);
        V t=nearOrtho(normal),w=cross(t,normal);
        c.slide=1.51/(dot(t,acc(t))+dot(w,acc(w))+1./(dt*drag*1.e6*p.r));
        c.load=0;
    }
    void shell(Grain& g,Member& member){
        // Euclidean closest point to an oriented extruded polygon. Treat
        // edge and vertex Voronoi regions explicitly near a broken corner.
        auto& a=member.piece->shape;
        Real mx=g.r+pore*rad;
        V p=g.p;
        if(p.x<a.lo.x-mx||p.z<a.lo.z-mx||p.y<a.lo.y-mx||
           p.x>a.hi.x+mx||p.z>a.hi.z+mx||p.y>a.hi.y+mx)return;
        Real y=dot(a.axis,p-a.mid);
        Real d=fabs(y)-a.h;
        if(d>=mx)return;
        V n=y>0?a.axis:-a.axis;
        Real side=-1.e8;int k=-1;
        for(int j=0;j<a.count;j++){
            Real w=dot(p-a.p[j],a.side[j]);
            if(w>mx)return;
            if(w>side){k=j;side=w;}
        }
        if(side>0.){
            V mid=p-a.axis*y;
            Real best=mx*mx;V q;
            for(int j=0;j<a.count;j++){
                if(dot(a.side[j],p-a.p[j])<-.000001)continue;
                V e=a.edge[j],u=mid-a.p[j];
                Real along=clamp(dot(u,e),0.,dot(e,a.p[a.next(j)]-a.p[j]));
                V v=u-e*along;
                Real s=sq(v);
                if(s<best){q=v;best=s;}
            }
            if(d>0.)q+=n*d;
            best+=max(d,0.)*max(d,0.);
            if(best>=mx*mx)return;
            d=sqrt(best);n=q/max(d,.0000001);
        }else if(side>d){d=side;n=a.side[k];}
        addBound(g,member,p-d*n,n,d-g.r,false);
    }
    void start(SheetSystem& sys,Real gap,Real die,Real gravity){
        for(int i:visited)head[i]=-1;
        visited.clear();links.clear();boundary.clear();
        int m=sys.bodies.size()-2;
        for(int i=0;i<nb;i++){
            auto& g=grains[i];
            g.v.y-=dt*gravity;
            V p=g.p;
            int id=key(X(p.x),Y(p.y),X(p.z));
            slot[i]=id;
            for(int b:{-width*width,0,width*width})for(int c:{-width,0,width})for(int k=-1;k<=1;k++){
                for(int t=head[id+b+c+k];t>=0;t=next[t])pair(g,grains[t]);
            }
            if(head[id]<0)visited.push_back(id);
            next[i]=head[id];head[id]=i;
            if(p.y<g.r+.082)addBound(g,sys.bodies[m],{p.x,0.,p.z},{0.,1.,0.},p.y-g.r,true);
            if(p.y>gap-g.r-.082){
                Real r=sqrt(p.x*p.x+p.z*p.z),side=r-die,d=gap-p.y;
                if(side>0.&&d>0.){
                    V u{p.x*side/r,-d,p.z*side/r};d=mag(u);
                    if(d<g.r+.082)addBound(g,sys.bodies[m+1],p-u,unit(u),d-g.r,true);
                }else if(side>d){
                    if(side<g.r+.082){
                        V n{p.x/r,0.,p.z/r};
                        addBound(g,sys.bodies[m+1],p-side*n,n,side-g.r,true);
                    }
                }else addBound(g,sys.bodies[m+1],{p.x,gap,p.z},{0.,-1.,0.},d-g.r,true);
            }
        }
        for(int i=0;i<m;i++){
            auto& piece=sys.bodies[i];
            auto& a=piece.piece->shape;
            V v{span,span,span};V lo=a.lo-v,hi=a.hi+v;
            int x1=X(hi.x),y1=Y(hi.y),z1=X(hi.z);
            for(int y=Y(lo.y);y<=y1;y++)for(int z=X(lo.z);z<=z1;z++)
             for(int x=X(lo.x);x<=x1;x++){
                for(int t=head[key(x,y,z)];t>=0;t=next[t])shell(grains[t],piece);
             }
        }
    }
    void solve(int pass){
        if(pass>=iterations)return;
        if(pass&1){
            for(auto i=boundary.rbegin();i!=boundary.rend();++i)i->integrate();
            for(auto i=links.rbegin();i!=links.rend();++i)i->integrate();
        }else{
            for(auto& c:links)c.integrate();
            for(auto& c:boundary)c.integrate();
        }
    }
    void end(Plate* die){
        for(auto& b:boundary){
            if(b.body->piece==die)toolLoad+=max(0.,-b.load*b.n.y);
            else if(b.body->piece->invMass)
              b.body->piece->normalImpulse+=fabs(b.load*dot(b.n,b.body->piece->shape.axis));
        }
        for(auto& b:links){
            V v=b.a->v-b.b->v;
            pressure+=max(0.,b.load)*rad;
            slip+=mag(b.tan)*mag(v-b.n*dot(b.n,v));
            if(b.sep>0.&&b.load<0.)separation+=max(0.,-dot(b.n,v)*b.load);
            strain+=max(.0,-b.sep);
        }
        for(auto &p:grains){
            p.v=p.v*(1.-dt*6.);
            if(sq(p.v)>1200.*1200.)p.v=1200.*unit(p.v);
            p.p+=dt*p.v;
        }
    }
    void save(int frame,int steps,Real hz){
        for(auto& p:grains){
            float s[]={float(p.p.x),float(p.p.y),float(p.p.z)};
            motion.write(reinterpret_cast<char*>(s),sizeof(s));
        }
        work<<frame<<" "<<pressure*hz*1.e-6<<" "<<strain/steps<<" "<<slip*hz*1.e-6<<" "<<separation*hz*1.e-6
             <<" "<<toolLoad*hz*1.e-6<<" "<<links.size()<<" "<<boundary.size()<<"\n";
        pressure=strain=slip=separation=toolLoad=0.;
    }
};
