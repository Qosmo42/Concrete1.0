// Dynamic diffuse/contact visibility in the moving frame of a fragment.
// The hemispheres turn with the surface even as an internal cavity opens.
#define VISIBILITY_LIBRARY
#include "visibility.cpp"
struct Basis{
    V a,b,c;
    V rotate(V p)const{return a*p.x+b*p.y+c*p.z;}
    V center; // w==0 when not present
};
struct Cast{
    int n,frames;
    float length;
    vector<int> ids;
    vector<V> pos,normal,theta;
    vector<Face> faces;
    vector<Basis> matrix;
    void init(FILE*in,int count){
        n=integer(in);frames=integer(in);int m=integer(in);
        length=float(integer(in))*.001f;
        read(in,pos,m);read(in,normal,m);read(in,ids,m);read(in,faces,integer(in));
        read(in,matrix,n*frames);
        for(int i=0;i<count;i++){
            float q=(i+.5f)/count;
            double angle=i*2.39996322972865332;
            theta.push_back(V{std::sqrt(q)*float(std::cos(angle)),std::sqrt(q)*float(std::sin(angle)),std::sqrt(1-q),0});
        }
    }
};
struct Render{
    Object obj;
    vector<V> p,tmp;
    vector<Face> selected;
    void run(const Cast& scene,const Basis* poses,unsigned char*dst){
        selected.clear();p.resize(scene.pos.size());
        for(size_t i=0;i<p.size();i++){
            const auto& a=poses[scene.ids[i]];
            V ref=scene.pos[i];
#ifdef CRISP_FILM
            ref.y*=a.center.w;
#endif
            p[i]=a.center+a.rotate(ref);
#ifdef CRISP_FILM
            if(p[i].x*p[i].x+p[i].z*p[i].z<193.f*193.f)p[i].y=std::max(.001f,p[i].y);
#endif
        }
        for(auto f:scene.faces)if(poses[scene.ids[f.a]].center.w!=0)selected.push_back(f);
        if(selected.empty())return;
        obj.build(p,tmp,selected);
        for(size_t i=0;i<p.size();i++){
            const auto& a=poses[scene.ids[i]];
            if(a.center.w==0)continue;
            V pole=scene.normal[i];
#ifdef CRISP_FILM
            if(pole.w<0.f)continue;
            pole.y/=a.center.w;
            pole=unit(pole);
#endif
            V u=unit(cross(pole,std::abs(pole.y)>.84f?V{1,0,0,0}:V{0,1,0,0}));
            V tangent=a.rotate(u),z=a.rotate(cross(pole,u)),n=a.rotate(pole);
            const float radius=scene.length;
#ifdef CRISP_FILM
            const float offset=.046f;
#else
            const float offset=radius*.00028f;
#endif
            V pt=p[i]+n*offset;
            float broad=0,near=0;
            for(const V ray:scene.theta){
                V dir=tangent*ray.x+z*ray.y+n*ray.z;
                float stop=radius;
#ifdef CRISP_FILM
                if(dir.y<-.0001f&&pt.x*pt.x+pt.z*pt.z<193.f*193.f)stop=std::min(stop,std::max(.001f,-pt.y/dir.y));
#endif
                float d=obj.trace(Ray(pt,dir),stop);
                float distance=d/radius;
                float x=std::max(0.f,1.f-distance);
                broad+=x/(1.f+distance*1.55f);
                near+=x/(1.f+distance*17.7f);
            }
            float s=254.997f/scene.theta.size();
            dst[2*i]=(unsigned char)std::round(broad*s);
            dst[2*i+1]=(unsigned char)std::round(near*s);
        }
    }
};
int main(int argc,char**argv){
    test();
    if(argc!=5)return 1;
    FILE *in=fopen(argv[1],"rb");if(!in)return 2;
    Cast cfg;
    auto now=[](){return std::chrono::steady_clock::now();};
    auto t0=now();
    cfg.init(in,std::atoi(argv[3]));fclose(in);
    int stride=cfg.pos.size()*2;
    vector<unsigned char> light(size_t(stride)*cfg.frames);
    std::atomic_int next(0),complete(0);
    auto worker=[&](){
        Render tracer;
        while(true){
            int k=next++;
            if(k>=cfg.frames)break;
            tracer.run(cfg,cfg.matrix.data()+k*cfg.n,light.data()+k*stride);
            auto n=++complete;
            if(n==1||n%10==0||n==cfg.frames){
                double sec=std::chrono::duration<double>(now()-t0).count();
                printf("poses %d/%d, vertices %d, time %.2f s, est. %.1f s\n",n,cfg.frames,stride/2,sec,sec*cfg.frames/n);fflush(stdout);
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
