#pragma once
// Convex three-dimensional candy cells. The contact mesh is an
// independent inward offset approximation of the optical surface.
#include <map>
struct Side {
    V n;
    std::vector<int> loop;
};
struct Edge {
    V axis;int first,last,l,r;
};
struct ShellCell {
    V mid,lo,hi;
    std::vector<V> p;
    std::vector<Side> faces;
    std::vector<Edge> edges;
    void init(std::istream& in,int points){
        int N;in>>N;faces.resize(N);
        std::map<std::pair<int,int>,int> shared;
        for(int i=0;i<N;i++){
            auto& poly=faces[i].loop;
            int m;in>>m;assert(m>=3&&m<30);poly.resize(m);
            for(auto& j:poly){in>>j;assert(j>=0&&j<points);}
            for(int k=0;k<m;k++){
                int a=poly[k],b=poly[(k+1)%m];
                auto item=shared.find({b,a});
                if(item==shared.end()){
                    shared[{a,b}]=(int)edges.size();
                    edges.push_back({{},a,b,i,-1});
                }else edges[item->second].r=i;
            }
        }
        for(auto& e:edges)assert(e.r>=0);
        p.resize(points);
    }
    void update(const std::vector<V>& local,V center,M x){
        lo=V{1.e6,1.e6,1.e6};hi=-lo;mid=center;
        for(int j=0;j<int(p.size());j++){
            V v=p[j]=center+x*local[j];
            lo=vmin(lo,v);hi=vmax(hi,v);
        }
        for(auto& f:faces){
            V a=p[f.loop[0]],raw;
            for(int k=2;k<int(f.loop.size());k++)raw+=cross(p[f.loop[k-1]]-a,p[f.loop[k]]-a);
            f.n=unit(raw);
        }
        for(auto& e:edges)e.axis=unit(p[e.last]-p[e.first]);
    }
    int face(V axis)const{
        int best=0;Real k=-1.e6;
        for(int j=0;j<int(faces.size());j++){
            Real u=dot(axis,faces[j].n);
            if(u>k){k=u;best=j;}
        }
        return best;
    }
    Real low(V axis)const{
        Real d=dot(p[0],axis);
        for(int i=1;i<int(p.size());i++)d=min(d,dot(axis,p[i]));
        return d;
    }
};
struct Plate {
    V position,velocity,omega;
    Q q;
    M inertiaLocal,ii,rot,moment;
    bool refresh=false;
    Real invMass=0,radius=0,area=0,weak=1;
    int layer=-1,flake=0;
    std::vector<V> local;
    ShellCell shape;
    M F=diagonal({1,1,1});
    Real plastic=0.,normalImpulse=0.,load=0.;
    V compressed;
    void read(std::istream& f){
        Real mass;V inertia;int n;
        f>>layer>>flake>>position>>q.v>>q.w>>mass>>inertia>>area>>weak>>n;
        assert(n>=4&&mass>1.e-11);
        invMass=1./mass;
        inertiaLocal=diagonal({1./inertia.x,1./inertia.y,1./inertia.z});
        Real half=.5*(inertia.x+inertia.y+inertia.z);
        moment=diagonal(V{half,half,half}-inertia);
        local.resize(n);for(auto& v:local){f>>v;radius=max(radius,mag(v));}
        shape.init(f,n);
    }
    void update(){
        rot=rotation(q);
        M r=rot*inertiaLocal;
        if(refresh&&plastic>.0001){
            M b=F*moment;
            M covariance=outer(b.x,F.x)+outer(b.y,F.y)+outer(b.z,F.z);
            Real t=covariance.x.x+covariance.y.y+covariance.z.z;
            r=rot*(diagonal({t,t,t})+covariance*(-1.)).inverseSym();
        }
        ii=outer(r.x,rot.x)+outer(r.y,rot.y)+outer(r.z,rot.z);
        shape.update(local,position,rot*F);
        load=normalImpulse=0.;
    }
    void advance(Real dt,Real damping){
        velocity=velocity*(1.-damping*dt);
        Real speed=mag(velocity);
        if(speed>2718.)velocity=velocity*(2718./speed);
        omega=omega*(1.-damping*1.66*dt);
        Real rate=mag(omega);
        if(rate>407.)omega=omega*(407./rate);
        position+=dt*velocity;
        q=(Q{omega*(.5*dt),1.}*q).normalize();
    }
    V speed(V r)const{return velocity+cross(omega,r);}
    void apply(V j,V r){velocity+=j*invMass;omega+=ii*cross(r,j);}
};
struct Witness {
    Real d=-1.e6;
    V n,anchor;
    int owner=-1,index=0;
    bool faces(const ShellCell& a,const ShellCell& b,int side,Real margin){
        for(int i=0;i<int(a.faces.size());i++){
            const auto& f=a.faces[i];
            Real distance=b.low(f.n)-dot(a.p[f.loop[0]],f.n);
            if(distance>margin)return false;
            if(distance>d+.00031){d=distance;n=f.n;owner=side;index=i;}
        }
        return true;
    }
    bool edges(const ShellCell& a,const ShellCell& b,Real margin){
        for(const auto& x:a.edges){
            const V u=a.faces[x.l].n,v=a.faces[x.r].n;
            for(const auto& y:b.edges){
                // Only edge pairs on a common Minkowski boundary
                // can supply an additional separating direction.
                Real A=dot(u,y.axis),B=dot(v,y.axis);
                if(A*B>=0.)continue;
                Real C=dot(b.faces[y.l].n,x.axis);
                if(A*C<=0.||C*dot(b.faces[y.r].n,x.axis)>=0.)continue;
                V r=cross(x.axis,y.axis);
                Real len=sq(r);
                if(len<1.e-11)continue;
                r=r*((A>0.?1.:-1.)/sqrt(len));
                V p=a.p[x.first],q=b.p[y.first];
                Real distance=dot(r,q-p);
                if(distance>margin)return false;
                if(distance>d+.00194){
                    owner=2;d=distance;n=r;
                    anchor=nearest(p,q,a.p[x.last]-p,b.p[y.last]-q);
                }
            }
        }
        return true;
    }
};
static bool interact(const ShellCell& a,const ShellCell& b,Real margin,Patch& h){
    Witness w;
    // Test the high-value rejection axis before the complete SAT.
    V center=b.mid-a.mid;
    if(b.low(center)+a.low(-center)>margin*mag(center))return false;
    if(!w.faces(a,b,0,margin)||!w.faces(b,a,1,margin)||!w.edges(a,b,margin))return false;
    h.axis=w.owner==1?-w.n:w.n;
    if(w.owner==2){h.add(w.anchor,w.d);return true;}
    const auto& ref=w.owner==0?a:b;
    const auto& other=w.owner==0?b:a;
    auto& face=ref.faces[w.index];
    auto& incidence=other.faces[other.face(-w.n)];
    V x[76],y[76];int count=0;
    for(int j:incidence.loop)x[count++]=other.p[j];
    V* source=x;V* out=y;
    V prev=ref.p[face.loop.back()];
    for(int j:face.loop){
        V next=ref.p[j];
        V bound=cross(next-prev,w.n);
        count=clip(source,count,out,bound,prev);
        if(!count)break;
        std::swap(source,out);prev=next;
    }
    for(int i=0;i<count;i++){
        Real d=dot(w.n,source[i]-prev);
        if(d<margin)h.add(source[i]-.5*d*w.n,d);
    }
    if(!h.size){
        // A very narrow grazing edge may have no incident face overlap.
        // Keep one conservative contact at the support vertex.
        V hit={};Real best=1.e7;
        for(V p:other.p)if(dot(w.n,p)<best){best=dot(w.n,p);hit=p;}
        h.add(hit-.5*w.d*w.n,w.d);
    }
    h.reduce();return true;
}
