// Off-line diffuse and near-field visibility of a free shell. All
// intersections are with its actual twice-refined moving triangles.
// The viewer retains its live reflections, lighting and camera response.
#include <algorithm>
#include <atomic>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <vector>
#include <thread>
#include <chrono>
#include <cassert>
using std::vector;
using V=float __attribute__((ext_vector_type(4)));
using U=unsigned;
constexpr float infinity=1.e30f;
static inline float dot(V a,V b){a*=b;return a.x+a.y+a.z;}
static inline V cross(V a,V b){return a.yzxw*b.zxyw-a.zxyw*b.yzxw;}
static inline V unit(V v){return v*(1.f/std::sqrt(std::max(1.e-17f,dot(v,v))));}
static inline V low(V a,V b){return __builtin_elementwise_min(a,b);}
static inline V high(V a,V b){return __builtin_elementwise_max(a,b);}
static inline float min3(V a){return std::min({a.x,a.y,a.z});}
static inline float max3(V a){return std::max({a.x,a.y,a.z});}
struct Face{int a,b,c;};
struct Edge{int a,b,c,d;};
template<class T>void read(FILE*f,vector<T>& p,int n){
  assert(n>=0);p.resize(n);
  if(fread(p.data(),sizeof(T),n,f)!=size_t(n))std::abort();
}
int integer(FILE*f){int q;if(fread(&q,4,1,f)!=1)std::abort();return q;}
struct Step{
    int n,after;
    vector<Edge> edge;
    vector<float> alpha;
    float factor;
    void readStep(FILE*f,float a){
        n=integer(f);after=integer(f);factor=.125f*a;
        read(f,edge,after-n);
        alpha.assign(n,a/16);
        for(auto& e:edge)if(e.d<0)alpha[e.a]=alpha[e.b]=0;
    }
    void apply(const V* src,V* dst)const{
        std::memcpy(dst,src,n*sizeof(V));
        int k=n;
        for(auto e:edge){
            V a=src[e.a],b=src[e.b],q=a+b,d=b-a;
            dst[e.a]+=alpha[e.a]*d;dst[e.b]-=alpha[e.b]*d;
            dst[k++]=q*.5f+(e.d<0?V{}:(src[e.c]+src[e.d]-q)*factor);
        }
    }
};
struct Ray{
    V o,d,inv;
    Ray(V origin,V dir):o(origin),d(dir),inv(1.f/(dir+1.e-19f)){}
};
struct Box{
    V lo=V{}+infinity,hi=V{}-infinity;
    void add(V q){lo=low(lo,q);hi=high(hi,q);}
    void add(const Box& b){lo=low(lo,b.lo);hi=high(hi,b.hi);}
    inline float entry(const Ray&r,float t)const{
        V a=(lo-r.o)*r.inv,b=(hi-r.o)*r.inv;
        float begin=std::max(0.f,max3(low(a,b)));
        float end=std::min(t,min3(high(a,b)));
        return end>=begin?begin:infinity;
    }
};
struct Node{
    Box box;
    int left,right,first,end;
};
struct Tri{
    V a,u,v,n;
    inline float hit(const Ray&r,float t)const{
        V delta=a-r.o;
        float det=dot(r.d,n),num=dot(delta,n);
        if(std::abs(det)<1.e-12f||num*det<=0.f||std::abs(num)>t*std::abs(det))return t;
        V h=cross(delta,r.d);
        float s=dot(h,v),q=-dot(h,u);
        if(det<0.f){s=-s;q=-q;}
        return s>=0.f&&q>=0.f&&s+q<=std::abs(det)?num/det:t;
    }
};
struct Object{
    vector<Tri> tris;
    vector<Node> nodes;
    vector<int> ids;
    vector<V> centers;
    vector<Box> bounds;
    int make(int first,int end){
        Box bound;
        for(int k=first;k<end;k++)bound.add(bounds[ids[k]]);
        int id=int(nodes.size());
        nodes.push_back({bound,-1,-1,first,end});
        if(end-first<=8)return id;
        V d=bound.hi-bound.lo;
        int axis=d.x>=d.y&&d.x>=d.z?0:d.y>d.z?1:2;
        float plane=.5f*(bound.lo[axis]+bound.hi[axis]);
        int mid=int(std::partition(ids.begin()+first,ids.begin()+end,[&](int i){return centers[i][axis]<plane;})-ids.begin());
        if(mid==first||mid==end)mid=(first+end)/2;
        int a=make(first,mid),b=make(mid,end);
        nodes[id].left=a;nodes[id].right=b;
        return id;
    }
    void build(vector<V>&p,vector<V>&norm,const vector<Face>&faces){
        int n=faces.size();
        norm.assign(p.size(),V{});
        nodes.clear();nodes.reserve(n/2);ids.resize(n);
        centers.resize(n);bounds.resize(n);tris.resize(n);
        for(int i=0;i<n;i++){
            auto e=faces[i];
            V a=p[e.a],b=p[e.b],c=p[e.c];
            V normal=cross(b-a,c-a);
            centers[i]=(a+b+c)*(1.f/3.f);
            bounds[i]={low(low(a,b),c),high(high(a,b),c)};
            norm[e.a]+=normal;norm[e.b]+=normal;norm[e.c]+=normal;
            ids[i]=i;
        }
        make(0,n);
        for(int i=0;i<n;i++){
            auto e=faces[ids[i]];
            V a=p[e.a],b=p[e.b],c=p[e.c];
            tris[i]={a,b-a,c-a,cross(b-a,c-a)};
        }
    }
    inline float trace(const Ray& ray,float distance)const{
        struct Hit{int id;float begin;};
        Hit stack[96];int top=0;
        int i=0;
        while(true){
            const auto &v=nodes[i];
            if(v.left<0){
                for(int k=v.first;k<v.end;k++)distance=tris[k].hit(ray,distance);
            }else{
                int l=v.left,r=v.right;
                float a=nodes[l].box.entry(ray,distance);
                float b=nodes[r].box.entry(ray,distance);
                if(a>b){std::swap(a,b);std::swap(l,r);}
                if(a<distance){
                    if(b<distance)stack[top++]={r,b};
                    i=l;continue;
                }
            }
            while(top&&stack[top-1].begin>=distance)--top;
            if(!top)break;
            i=stack[--top].id;
        }
        return distance;
    }
};
struct Settings{
    Step a,b;
    vector<Face> faces;
    vector<V> hemisphere;
    vector<int> tangent;
    int steps;
    void init(FILE*in,int samples){
        steps=integer(in);a.readStep(in,.431f);b.readStep(in,.82f);
        read(in,faces,integer(in));
        tangent.assign(a.after,-1);
        for(const auto& f:faces){
            if(f.a<a.after&&tangent[f.a]<0)tangent[f.a]=f.b;
            if(f.b<a.after&&tangent[f.b]<0)tangent[f.b]=f.c;
            if(f.c<a.after&&tangent[f.c]<0)tangent[f.c]=f.a;
        }
        for(int t:tangent)assert(t>=0);
        for(int i=0;i<samples;i++){
            float q=(i+.5f)/samples;
            double u=i*2.39996322972865332;
            hemisphere.push_back(V{std::sqrt(q)*float(std::cos(u)),std::sqrt(q)*float(std::sin(u)),std::sqrt(1-q),0});
        }
    }
};
struct Tracer{
    Object obj;
    vector<V> p,mid,n;
    void apply(const Settings& cfg,const V*src,unsigned char*dst){
        p.resize(cfg.b.after);mid.resize(cfg.a.after);
        cfg.a.apply(src,mid.data());cfg.b.apply(mid.data(),p.data());
        obj.build(p,n,cfg.faces);
        const float maxR=51.f;
        for(int i=0;i<cfg.a.after;i++){
            V normal=unit(n[i]),origin=p[i]+normal*.013f;
            V z=unit(cross(normal,p[cfg.tangent[i]]-p[i]));
            V x=cross(z,normal);
            float weight=0.f,contact=0.f;
            for(auto v:cfg.hemisphere){
                V direction=x*v.x+z*v.y+normal*v.z;
                float d=obj.trace(Ray(origin,direction),maxR);
                float visibility=std::max(0.f,1.f-d/maxR);
                weight+=visibility/(1.f+d*.041f);
                contact+=visibility/(1.f+d*.452f);
            }
            float scale=255.f/cfg.hemisphere.size();
            dst[2*i]=(unsigned char)std::round(weight*scale);
            dst[2*i+1]=(unsigned char)std::round(contact*scale);
        }
    }
};
void test(){
    Tri t{V{1,2,3,0},V{1,0,0,0},V{0,1,0,0},V{0,0,1,0}};
    for(int s:{-1,1}){
        auto check=[&](float x,float y){
            V o{1+x,2+y,3+float(s),0},d{0,0,-float(s),0};
            return t.hit(Ray(o,d),42);
        };
        assert(check(.2f,.4f)==1.f);
        assert(check(.68f,.6f)==42.f);
        assert(check(.24f,-.6f)==42.f);
    }
}
#ifndef VISIBILITY_LIBRARY
int main(int argc,char**argv){
    test();
    if(argc!=5)return 1;
    FILE *in=fopen(argv[1],"rb");if(!in)return 2;
    Settings cfg;
    auto now=[](){return std::chrono::steady_clock::now();};
    auto t0=now();
    cfg.init(in,std::atoi(argv[3]));
    vector<V> samples;read(in,samples,cfg.steps*cfg.a.n);
    fclose(in);
    int result=cfg.a.after*2;
    vector<unsigned char> light(size_t(result)*cfg.steps);
    std::atomic_int next(0),complete(0);
    auto worker=[&](){
        Tracer tracer;
        while(true){
            int k=next++;
            if(k>=cfg.steps)break;
            tracer.apply(cfg,samples.data()+k*cfg.a.n,light.data()+k*result);
            auto n=++complete;
            if(n==1||n%10==0||n==cfg.steps){
                double sec=std::chrono::duration<double>(now()-t0).count();
                printf("poses %d/%d, vertices %d, time %.2f s, estimated %.1f s\n",n,cfg.steps,cfg.a.after,sec,sec*cfg.steps/n);
                fflush(stdout);
            }
        }
    };
    vector<std::thread> jobs;
    for(int k=0;k<std::atoi(argv[4]);k++)jobs.emplace_back(worker);
    for(auto& j:jobs)j.join();
    FILE *out=fopen(argv[2],"wb");if(!out)return 3;
    if(fwrite(light.data(),1,light.size(),out)!=light.size())return 4;
    fclose(out);
}
#endif
