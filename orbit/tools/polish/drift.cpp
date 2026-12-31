// A moving-boundary air grid and Lagrangian dust tracers for fired clay.
// Millimetres and seconds. The large bodies drive the air, not vice versa.
#include <cstdio>
#include <cstdlib>
#include <array>
#include <algorithm>
#include <chrono>
#include <cmath>
#include <vector>
#include <cstdint>
using namespace std;
constexpr int X=94,Y=30,Z=82,W=X*Y, N=X*Y*Z, film=352;
constexpr float h=4.8f, ih=1.f/h;
struct Vec{
    float x,y,z;
    Vec operator+(Vec b)const{return{x+b.x,y+b.y,z+b.z};}
    Vec operator-(Vec b)const{return{x-b.x,y-b.y,z-b.z};}
    Vec operator*(float r)const{return{x*r,y*r,z*r};}
    float dot(Vec p)const{return x*p.x+y*p.y+z*p.z;}
    float square()const{return dot(*this);}
    Vec clip(float r)const{float q=square();return q<=r*r?*this:*this*(r/sqrtf(q));}
};
constexpr Vec offset={X*.5f-.5f,-.5f,Z*.5f-.5f};
template<class T>inline T mix(T a,T b,float r){return a+(b-a)*r;}
struct Mat{
    float m[3][4];
    Vec at(Vec p)const{
        auto dot=[&](int i){return m[i][0]*p.x+m[i][1]*p.y+m[i][2]*p.z+m[i][3];};
        return {dot(0),dot(1),dot(2)};
    }
};
struct Site{Vec p;int owner;};
struct Seed{Vec p,v;float mass,tau,stamp,bias;};
struct Tracer{
    Vec p,v;
    float mass,rest,frag,rate,tau,curl,turb;
    uint32_t random;
    float noise(){
        random^=random<<13;random^=random>>17;random^=random<<5;
        return (random>>8)*(2.f/16777216.f)-1.f;
    }
};
template<class T>vector<T> read(FILE* f,int n){
    vector<T> a(n);
    if(fread(a.data(),sizeof(T),n,f)!=size_t(n))abort();
    return a;
}
template<class T>void put(FILE* f,const vector<T>& a){
    if(fwrite(a.data(),sizeof(T),a.size(),f)!=a.size())abort();
}
struct Cell{
    int k; float a,b,c;
    bool inside(Vec p){
        const Vec q=p*ih+offset;
        if(q.x<0||q.y<0||q.z<0||q.x>=X-1||q.y>=Y-1||q.z>=Z-1)return false;
        int i=int(q.x),j=int(q.y),l=int(q.z);
        a=q.x-i;b=q.y-j;c=q.z-l;k=i+j*X+l*W;
        return true;
    }
    template<class T>T sample(const vector<T>& v)const{
        auto plane=[&](int h){return mix(mix(v[h],v[h+1],a),mix(v[h+X],v[h+X+1],a),b);};
        return mix(plane(k),plane(k+W),c);
    }
    template<class F>inline void scatter(F fn)const{
        auto plane=[&](int o,float s){
            fn(o,(1-a)*(1-b)*s);fn(o+1,a*(1-b)*s);
            fn(o+X,(1-a)*b*s);fn(o+X+1,a*b*s);
        };
        plane(k,1-c);plane(k+W,c);
    }
};
struct Volume{
    int ticks,bodies,first;
    float radius,spacing;
    vector<Site> points;
    vector<Mat> transforms;
    vector<float> gap;
    vector<int> stops;
    vector<Seed> sources;
    vector<Tracer> motes;
    size_t next=0,saved=0;
    vector<Vec> pos,air,carry,flux,face,wall;
    vector<float> solid,pressure,rhs,inverse;
    vector<float> deposit,amount,marks;
    double stuck=0,bed=0,total=0,lost=0;
    void setup(FILE* in){
        const auto i=read<int>(in,6);
        ticks=i[0];bodies=i[1];first=i[5];
        auto t=read<float>(in,2);
        radius=t[0];spacing=t[1];
        gap=read<float>(in,ticks);stops=read<int>(in,i[3]);
        points=read<Site>(in,i[2]);transforms=read<Mat>(in,bodies*ticks);
        sources=read<Seed>(in,i[4]);
        pos.resize(N);air.resize(N);carry.resize(N);flux.resize(N);face.resize(N);wall.resize(N);
        pressure.resize(N);rhs.resize(N);inverse.resize(N);solid.resize(N);
        deposit.resize(film*film);amount.reserve(N*stops.size());marks.reserve(film*film*stops.size());
        for(int z=0;z<Z;z++)for(int y=0;y<Y;y++)for(int x=0;x<X;x++)
            pos[x+y*X+z*W]=(Vec{float(x),float(y),float(z)}-offset)*h;
    }
    void occupy(int t,int u){
        // Area fraction at a wall is reconstructed from volume splats.
        fill(solid.begin(),solid.end(),0.f);
        fill(wall.begin(),wall.end(),Vec{});
        const float rate=180.f/(u-t);
        const float q=spacing/h,volume=q*q*q;
        const Mat* a=&transforms[t*bodies];const Mat* b=&transforms[u*bodies];
        for(const auto &node:points){
            Vec p=a[node.owner].at(node.p),r=b[node.owner].at(node.p);
            Vec v=((r-p)*rate).clip(2100.f);
            Cell sample;
            if(!sample.inside((r+p)*.5f))continue;
            sample.scatter([&](int i,float f){
                solid[i]+=f*volume;wall[i]=wall[i]+v*(volume*f);
            });
        }
        const float yhead=.5f*(gap[u]+gap[t]),speed=(gap[u]-gap[t])*rate;
        for(int i=0;i<N;i++){
            const auto p=pos[i];
            if(solid[i]>.000001f)wall[i]=wall[i]*(1.f/solid[i]);
            float d=0.f;
            if(p.y>=yhead-h&&p.x*p.x+p.z*p.z<radius*radius){
                const float r=p.y<yhead+21.f?radius:50.f;
                const float v=clamp(.5f+(r-sqrtf(p.x*p.x+p.z*p.z))*ih,0.f,1.f);
                d=v*clamp(.5f+(p.y-yhead)*ih,0.f,1.f);
            }
            if(d>.0f)wall[i]=mix(wall[i],Vec{0,speed,0},d);
            solid[i]=clamp(solid[i]*1.193f+d,0.f,1.f);
        }
    }
    void advance(float dt){
        // Semi-Lagrangian convection. The pressure projection is on face
        // fluxes and includes motion of both the die and the clay matrix.
        for(int i=0;i<N;i++){
            Vec p=pos[i];
            Cell c;
            if(!c.inside(p-air[i]*dt))carry[i]=air[i]*.40f;
            else carry[i]=c.sample(air)*.993f;
            carry[i]=mix(carry[i],wall[i],.54f*solid[i]);
        }
        // A newly opened crack emits a local impulse, directed with the
        // departing flake. No imposed radial wind or expansion in time.
        for(int i=0;i<N-W;i++){
            auto open=[&](int j){return max(.024f,1.f-max(solid[i],solid[j]));};
            Vec w={open(i+1),open(i+X),open(i+W)};
            const Vec a=carry[i],u=wall[i];
            auto boundary=[&](int j,float x,float y){
                float r=solid[j]/max(.0001f,solid[i]+solid[j]);
                return mix(x,y,r);
            };
            Vec f={
                mix(boundary(i+1,u.x,wall[i+1].x),.5f*(a.x+carry[i+1].x),w.x),
                mix(boundary(i+X,u.y,wall[i+X].y),.5f*(a.y+carry[i+X].y),w.y),
                mix(boundary(i+W,u.z,wall[i+W].z),.5f*(a.z+carry[i+W].z),w.z)
            };
            if(i%W<X){f.y=0.f;w.y=0.f;}
            face[i]=w;flux[i]=f;
        }
        for(int z=1;z<Z-1;z++)for(int y=1;y<Y-1;y++)for(int x=1,i=z*W+y*X+1;x<X-1;x++,i++){
            Vec v=flux[i],q=face[i];
            float divergence=v.x+v.y+v.z-flux[i-1].x-flux[i-X].y-flux[i-W].z;
            float den=q.x+q.y+q.z+face[i-1].x+face[i-X].y+face[i-W].z;
            rhs[i]=-divergence;
            inverse[i]=1.f/max(.761f,den);
            pressure[i]*=.788f;
        }
        for(int j=0;j<18;j++){
            for(int z=1;z<Z-1;z++)for(int y=1;y<Y-1;y++)for(int x=1,i=z*W+y*X+1;x<X-1;x++,i++){
                float s=rhs[i]+face[i-1].x*pressure[i-1]+face[i].x*pressure[i+1]
                        +face[i-X].y*pressure[i-X]+face[i].y*pressure[i+X]
                        +face[i-W].z*pressure[i-W]+face[i].z*pressure[i+W];
                pressure[i]=mix(pressure[i],s*inverse[i],1.467f);
            }
        }
        for(int i=0;i<N-W;i++){
            Vec w=face[i];
            flux[i].x+=w.x*(pressure[i]-pressure[i+1]);
            flux[i].y+=w.y*(pressure[i]-pressure[i+X]);
            flux[i].z+=w.z*(pressure[i]-pressure[i+W]);
        }
        for(int z=1;z<Z-1;z++)for(int y=1;y<Y-1;y++)for(int x=1,i=z*W+y*X+1;x<X-1;x++,i++){
            auto a=flux[i];
            Vec p={a.x+flux[i-1].x,a.y+flux[i-X].y,a.z+flux[i-W].z};
            air[i]=mix(p*.5f,wall[i],solid[i]*.433f).clip(1830.f);
        }
    }

void release(int u){
        // Spread the impulse of the issuing fine jet over adjacent cells
        // rather than driving a fixed cone. Two tracers on the same crack
        // share the cell's velocity field but have different drag times.
        while(next<sources.size()&&sources[next].stamp*180.f<=u){
            const auto s=sources[next++];
            total+=s.mass;
            float tau=max(s.tau,.00029f);
            Vec v=s.v.clip(1620.);
            Tracer q{s.p,v,s.mass,.016f+.012f*s.bias,.016f,.0f,tau,s.bias,.0f,uint32_t(next)*5897197u};
            motes.push_back(q);
            Cell c;
            if(!c.inside(s.p))continue;
            c.scatter([&](int i,float amount){
                float push=min(.22f,amount*s.mass*.053f);
                air[i]=mix(air[i],v,push);
            });
        }
    }
    void settle(Tracer& t){
        float x=(t.p.x/388.f+.50f)*film-.5f,z=(t.p.z/388.f+.50f)*film-.5f;
        if(x<=0||z<=0||x>=film-1||z>=film-1||t.p.x*t.p.x+t.p.z*t.p.z>193.f*193.f){lost+=t.mass;return;}
        int i=int(x),j=int(z);
        float a=x-i,b=z-j;
        deposit[j*film+i]+=(1.f-a)*(1.f-b)*t.mass;
        deposit[j*film+i+1]+=a*(1.f-b)*t.mass;
        deposit[(j+1)*film+i]+=(1.f-a)*b*t.mass;
        deposit[(j+1)*film+i+1]+=a*b*t.mass;
        bed+=t.mass;
    }
    void drift(float dt,float cap){
        size_t active=0;
        for(auto q:motes){
            Cell s;
            if(!s.inside({q.p.x,max(2.5f,q.p.y),q.p.z})){lost+=q.mass;continue;}
            float occ=s.sample(solid);
            // Stick to rough surfaces if the cell closes around this
            // mote, after the initial sub-resolution discharge.
            q.rate+=dt;
            if(occ>.825f&&q.rate>q.rest+.011f){stuck+=q.mass;continue;}
            if(q.rate>.06f&&q.noise()>1.f-.124f*occ*dt*58.f){stuck+=q.mass;continue;}
            Vec carrier=s.sample(air);
            float r=sqrtf(carrier.square());
            float mixing=(3.09f+.11f*r+.013f*sqrtf(q.v.square()))*sqrtf(.012f/dt);
            Vec a=carrier+Vec{q.noise(),q.noise(),q.noise()}*mixing;
            // A sub-cell velocity contribution lasts for the expansion
            // of a crack. After that, drag and gravity set the drift.
            float tau=q.tau+q.frag*max(0.f,1.f-q.rate/(.021f+q.rest));
            float atten=expf(-dt/tau);
            a.y-=q.tau*9810.f;
            Vec dest=q.p+a*dt+(q.v-a)*(tau*(1.f-atten));
            q.v=mix(a,q.v,atten);
            if(dest.y<.084f){settle(q);continue;}
            if(dest.y>=cap&&dest.x*dest.x+dest.z*dest.z<radius*radius){
                if(q.p.y<cap+4.f){stuck+=q.mass;continue;}
            }
            q.p=dest;
            motes[active++]=q;
        }
        motes.resize(active);
    }
    void sample(){
        vector<float> density(N,0.f);
        for(auto& a:motes){
            Cell c;
            if(!c.inside({a.p.x,max(2.52f,a.p.y),a.p.z}))continue;
            c.scatter([&](int i,float weight){density[i]+=a.mass*weight;});
        }
        amount.insert(amount.end(),density.begin(),density.end());
        marks.insert(marks.end(),deposit.begin(),deposit.end());
        saved++;
    }
    void run(FILE* out){
        auto now=[](){return chrono::steady_clock::now();};
        auto start=now();int t=0,j=0;
        while(t<ticks){
            if(t==stops[saved])sample();
            if(t==ticks-1)break;
            int u=min(stops[saved],t+(t>=first-3&&t<first+79?1:(t>=first+257?3:2)));
            if(next>=sources.size()&&motes.empty()){t=u;continue;}
            if(sources[0].stamp*180.f<=u){
                occupy(t,u);release(u);
                float dt=(u-t)/180.f;
                advance(dt);drift(dt,gap[u]);j++;
                if(j%100==0)fprintf(stderr,"frame %d, %zu particles taking %.2f s\n",u,motes.size(),chrono::duration<double>(now()-start).count());
            }
            t=u;
        }
        double free=0;
        for(auto &m:motes)free+=m.mass;
        fprintf(stderr,"tracer mass fraction in air %.5f deposit %.5f on pieces %.5f escaped %.5f balance error %.8f\n",
                free/total,bed/total,stuck/total,lost/total,1.-(free+bed+stuck+lost)/total);
        if(stops.size()!=saved||abs(1.-(free+bed+stuck+lost)/total)>1.e-5)abort();
        put(out,vector<int>{X,Y,Z,film,int(saved)});put(out,vector<float>{h});put(out,amount);put(out,marks);
    }
};
int main(int argc,char** argv){
    if(argc!=3)return 1;
    FILE* in=fopen(argv[1],"rb");if(!in)return 2;
    Volume grid;grid.setup(in);fclose(in);
    FILE* out=fopen(argv[2],"wb");if(!out)return 3;
    grid.run(out);fclose(out);return 0;
}
