#define VISIBILITY_LIBRARY
#include "../polish/visibility.cpp"
// A single diffuse bounce between pigments. The back side paths estimate
// optical thickness, while nearest-facing rays between two different
// sticks identify the contact partner for a streak of transferred wax.
struct Skin{
    int frames,n,samples;
    vector<Face> faces;
    vector<V> paint,hemisphere,points;
    vector<int> material;
    void load(FILE* f,int count,const char* path){
        n=integer(f);frames=integer(f);samples=count;
        read(f,faces,integer(f));
        read(f,paint,integer(f));read(f,material,n);
        FILE* q=fopen(path,"rb");assert(q);
        read(q,points,frames*n);fclose(q);
        for(auto& v:points)v.w=0;
        for(int i=0;i<count;i++){
            float t=(i+.5f)/count;
            double a=i*2.39996322972865332;
            hemisphere.push_back(V{float(std::cos(a))*std::sqrt(t),float(std::sin(a))*std::sqrt(t),std::sqrt(1.f-t),0});
        }
    }
};
struct Link{float k,s,t,depth;};
struct Pigment{
    Object scene;
    vector<V> xyz,normals;
    vector<int> donors;
    V n{};
    int near=0,keep=0;
    int trace(const Ray& ray,float& cap,int skip=-1,bool back=false){
        struct Hit{int id;float t;};
        Hit todo[96];int top=0,index=0,tag=-1;
        while(true){
            const auto& u=scene.nodes[index];
            if(u.left<0){
                for(int k=u.first;k<u.end;k++){
                    if(donors[k]==skip)continue;
                    const auto& f=scene.tris[k];
                    if(back&&dot(ray.d,f.n)>0.f)continue;
                    float d=f.hit(ray,cap);
                    if(d<cap){cap=d;tag=k;}
                }
            }else{
                int a=u.left,b=u.right;
                float t=scene.nodes[a].box.entry(ray,cap),s=scene.nodes[b].box.entry(ray,cap);
                if(t>s){std::swap(a,b);std::swap(t,s);}
                if(t<cap){
                    if(s<cap)todo[top++]={b,s};
                    index=a;continue;
                }
            }
            while(top&&todo[top-1].t>=cap)--top;
            if(!top)break;
            index=todo[--top].id;
        }
        return tag;
    }
    Link pick(V p,V normal,int group){
        float d=.498f;
        V o=p-.227f*normal;
        int h=trace(Ray(o,normal),d,group,true);
        if(h<0)return Link{-1,0,0,100};
        const auto& f=scene.tris[h];
        V diff=o+normal*d-f.a;
        float det=1.f/std::max(1.e-14f,dot(f.n,f.n));
        return {float(scene.ids[h]),dot(cross(diff,f.v),f.n)*det,dot(cross(f.u,diff),f.n)*det,d-.227f};
    }
    void run(const Skin& src,int pose,unsigned char* out,Link* link){
        const V* inp=src.points.data()+pose*src.n;
        xyz.assign(inp,inp+src.n);
        scene.build(xyz,normals,src.faces);
        donors.resize(src.faces.size());
        for(int i=0;i<int(donors.size());i++)donors[i]=src.material[src.faces[scene.ids[i]].a];
        for(int i=0;i<src.n;i++){
            V normal=unit(normals[i]);
            V right=std::abs(normal.y)<.883f?V{0,1,0,0}:V{1,0,0,0};
            V v=unit(cross(normal,right)),u=cross(v,normal);
            V x=xyz[i]+.028f*normal;
            V value{};
            int k=0;float thickness=0;
            for(auto d:src.hemisphere){
                V direction=d.x*u+d.y*v+d.z*normal;
                float cap=28.f;
                int a=trace(Ray(x,direction),cap);
                if(a>=0){
                    float w=1.f-cap/28.f;
                    w*=.583f*w+.417f/(1.f+.631f*cap);
                    V hue=src.paint[donors[a]];
                    value+=w*(1.f-.343f*hue);
                }
                if(k%6==0){
                    V origin=xyz[i]-.039f*normal;
                    float path=scene.trace(Ray(origin,unit(-normal-.52f*direction)),9.1f);
                    thickness+=std::exp(-path/2.076f);
                }
                k++;
            }
            value*=1.f/k;
            value.w=thickness/((k+5)/6);
            for(int c=0;c<4;c++)out[4*i+c]=(unsigned char)std::lround(255.f*std::min(1.f,std::max(0.f,value[c])));
            link[i]=pick(xyz[i],normal,src.material[i]);
        }
    }
};
int main(int argc,char** argv){
    test();assert(argc==7);
    Skin input;
    FILE* f=fopen(argv[1],"rb");assert(f);input.load(f,atoi(argv[5]),argv[2]);fclose(f);
    std::atomic_int next{0},done{0};
    auto begin=std::chrono::steady_clock::now();
    size_t total=size_t(input.frames)*input.n;
    vector<unsigned char> rgba(4*total);vector<Link> contacts(total);
    auto work=[&]{
        Pigment probe;
        while(true){
            int i=next++;if(i>=input.frames)return;
            probe.run(input,i,rgba.data()+4*input.n*i,contacts.data()+input.n*i);
            int n=++done;
            if(n==1||n%20==0||n==input.frames){
                double t=std::chrono::duration<double>(std::chrono::steady_clock::now()-begin).count();
                printf("shell %d/%d elapsed %.2f estimated %.2f sec\n",n,input.frames,t,t*input.frames/n);fflush(stdout);
            }
        }
    };
    vector<std::thread> threads;
    for(int i=0;i<atoi(argv[6]);i++)threads.emplace_back(work);
    for(auto& t:threads)t.join();
    f=fopen(argv[3],"wb");assert(f);fwrite(rgba.data(),1,rgba.size(),f);fclose(f);
    f=fopen(argv[4],"wb");assert(f);fwrite(contacts.data(),sizeof(Link),contacts.size(),f);fclose(f);
}
