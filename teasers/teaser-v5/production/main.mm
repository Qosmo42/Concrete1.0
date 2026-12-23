#import <Foundation/Foundation.h>
#import <Metal/Metal.h>
#import <MetalKit/MetalKit.h>
#include <string>
#include "model.h"
int W,H,SW;
#include "motion.h"
#include <chrono>
id<MTLDevice> gpu;
id<MTLCommandQueue> queue;
id<MTLLibrary> lib;
id<MTLRenderPipelineState> shadowPass,scenePass;
id<MTLComputePipelineState> blurPass,finish;
id<MTLDepthStencilState> zstate;
id<MTLTexture> type,glyph,homepage,alternate,card0,card1,depth,color,shadowMap,acc,out;
struct Cached {std::string name;id<MTLTexture> tex;unsigned used=0;};
Cached pages[5];unsigned serial=0;
auto t0=std::chrono::steady_clock::now();
double now(){return std::chrono::duration<double>(std::chrono::steady_clock::now()-t0).count();}
id<MTLTexture> load(NSString *path){
    MTKTextureLoader *loader=[[MTKTextureLoader alloc]initWithDevice:gpu];
    NSError *e=nil;
    auto tex=[loader newTextureWithContentsOfURL:[NSURL fileURLWithPath:path] options:@{MTKTextureLoaderOptionSRGB:@NO,MTKTextureLoaderOptionGenerateMipmaps:@YES,MTKTextureLoaderOptionOrigin:MTKTextureLoaderOriginTopLeft} error:&e];
    if(!tex){NSLog(@"%@",e);exit(2);}
    return tex;
}
id<MTLTexture> screen(const char *tag){
    serial++;
    Cached* last=&pages[0];
    for(auto& p:pages){
        if(p.name==tag){p.used=serial;return p.tex;}
        if(p.used<last->used)last=&p;
    }
    last->name=tag;last->used=serial;
    last->tex=load([NSString stringWithFormat:@"capture/%s.png",tag]);
    return last->tex;
}
id<MTLTexture> make(int n,MTLPixelFormat fmt,bool render,bool shared=false){
    auto td=[MTLTextureDescriptor texture2DDescriptorWithPixelFormat:fmt width:n height:(render&&n==SW?SW:H) mipmapped:NO];
    td.usage=MTLTextureUsageShaderRead|(render?MTLTextureUsageRenderTarget:MTLTextureUsageShaderWrite);
    td.storageMode=shared?MTLStorageModeShared:MTLStorageModePrivate;
    return [gpu newTextureWithDescriptor:td];
}
id<MTLRenderPipelineState> pipeline(NSString* v,NSString* f){
    auto pd=[MTLRenderPipelineDescriptor new];
    pd.vertexFunction=[lib newFunctionWithName:v];
    if(f){
        pd.fragmentFunction=[lib newFunctionWithName:f];
        pd.colorAttachments[0].pixelFormat=MTLPixelFormatRGBA16Float;
    }
    pd.depthAttachmentPixelFormat=MTLPixelFormatDepth32Float;
    NSError *e=nil;
    auto p=[gpu newRenderPipelineStateWithDescriptor:pd error:&e];
    if(!p){NSLog(@"%@",e);exit(2);}
    return p;
}
id<MTLComputePipelineState> compute(NSString *name){
    NSError *e=nil;
    auto p=[gpu newComputePipelineStateWithFunction:[lib newFunctionWithName:name] error:&e];
    if(!p){NSLog(@"%@",e);exit(2);}
    return p;
}
void prepare(){
    gpu=MTLCreateSystemDefaultDevice();
    queue=[gpu newCommandQueue];
    NSError *err=nil;
    NSString *src=[NSString stringWithContentsOfFile:@"production/look.metal" encoding:NSUTF8StringEncoding error:&err];
    lib=[gpu newLibraryWithSource:src options:nil error:&err];
    if(!lib){NSLog(@"%@",err);exit(2);}
    shadowPass=pipeline(@"shadowV",nil);scenePass=pipeline(@"sceneV",@"paint");
    auto ds=[MTLDepthStencilDescriptor new];ds.depthCompareFunction=MTLCompareFunctionLess;ds.depthWriteEnabled=YES;
    zstate=[gpu newDepthStencilStateWithDescriptor:ds];
    blurPass=compute(@"blur");finish=compute(@"finish");
    SW=W<700?1536:3072;
    if(W==SW)SW+=64;
    shadowMap=make(SW,MTLPixelFormatDepth32Float,true);
    depth=make(W,MTLPixelFormatDepth32Float,true);
    color=make(W,MTLPixelFormatRGBA16Float,true);
    acc=make(W,MTLPixelFormatRGBA16Float,false);
    out=make(W,MTLPixelFormatRGBA8Unorm,false,true);
    glyph=load(@"work/glyph.png");type=load(@"work/type.png");
    
    meshes();
}
void paint(id<MTLCommandBuffer> cb,bool light){
    auto d=[MTLRenderPassDescriptor renderPassDescriptor];
    d.depthAttachment.texture=light?shadowMap:depth;
    d.depthAttachment.loadAction=MTLLoadActionClear;
    d.depthAttachment.clearDepth=1;
    d.depthAttachment.storeAction=light?MTLStoreActionStore:MTLStoreActionDontCare;
    if(!light){
        d.colorAttachments[0].texture=color;
        d.colorAttachments[0].loadAction=MTLLoadActionClear;
        d.colorAttachments[0].clearColor=MTLClearColorMake(.914,.904,.858,0.);
        d.colorAttachments[0].storeAction=MTLStoreActionStore;
    }
    auto enc=[cb renderCommandEncoderWithDescriptor:d];
    [enc setRenderPipelineState:light?shadowPass:scenePass];
    [enc setDepthStencilState:zstate];
    [enc setVertexBytes:&F length:sizeof(F) atIndex:2];
    if(!light){
        [enc setFragmentBytes:&F length:sizeof(F) atIndex:0];
        [enc setFragmentTexture:shadowMap atIndex:0];
        [enc setFragmentTexture:glyph atIndex:1];[enc setFragmentTexture:homepage atIndex:2];[enc setFragmentTexture:alternate atIndex:3];
        [enc setFragmentTexture:type atIndex:4];[enc setFragmentTexture:card0 atIndex:5];[enc setFragmentTexture:card1 atIndex:6];
    }else [enc setDepthBias:.000012 slopeScale:1.35 clamp:.003];
    for(auto m:models)if(!light||m!=&flat)m->draw(enc);
    [enc endEncoding];
}
void effect(id<MTLCommandBuffer> cb,bool last){
    auto enc=[cb computeCommandEncoder];
    [enc setComputePipelineState:last?finish:blurPass];
    [enc setTexture:last?acc:color atIndex:0];
    [enc setTexture:last?out:acc atIndex:1];
    if(last)[enc setTexture:type atIndex:2];
    [enc setBytes:&F length:sizeof(F) atIndex:0];
    [enc dispatchThreads:MTLSizeMake(W,H,1) threadsPerThreadgroup:MTLSizeMake(16,16,1)];
    [enc endEncoding];
}
// The source timeline is in animation seconds. Additional breathing room is
// distributed over views that carry real interface text. The score follows
// the very same map, including the individual notes and finger contacts.
constexpr float editClock[][3]={
    {0.060f,0.710f,0.180f},
    {0.860f,1.830f,0.450f},
    {2.090f,3.110f,0.400f},
    {3.690f,5.410f,0.080f},
    {5.620f,6.620f,0.270f},
    {6.690f,8.150f,0.240f},
    {8.180f,8.990f,0.230f},
    {9.070f,11.380f,0.420f},
    {11.500f,12.170f,0.160f},
    {12.430f,13.650f,0.210f},
    {13.950f,14.560f,0.170f},
    {14.680f,15.580f,0.180f},
    {17.780f,19.820f,0.080f},
    {22.690f,24.670f,0.100f},
    {25.100f,26.490f,0.380f},
    {27.190f,27.950f,0.100f},
    {28.550f,30.000f,0.350f},
};
float filmTime(float wall){
    float lo=wall-4.05f, hi=wall+.01f;
    for(int i=0;i<23;i++){
        float t=(lo+hi)*.5f, sec=t;
        for(auto &r:editClock)sec+=r[2]*S(r[0],r[1],t);
        if(sec>wall)hi=t;else lo=t;
    }
    return (lo+hi)*.5f;
}
int main(int argc,char**argv){@autoreleasepool{
    if(argc<7){fprintf(stderr,"render width height samples fps startFrame count [step]\n");return 1;}
    W=atoi(argv[1]);H=atoi(argv[2]);ratio=float(W)/float(H);int samples=atoi(argv[3]),fps=atoi(argv[4]),start=atoi(argv[5]),count=atoi(argv[6]),step=argc>7?atoi(argv[7]):1;
    const bool finalTime=getenv("DESKTOP_FILM")!=nullptr;
    prepare();
    fprintf(stderr,"Ready in %.2fs\n",now());
    std::vector<unsigned char> buffer(W*H*4);
    for(int i=0;i<count;i++){@autoreleasepool{
        int frame=start+i*step;
        float t=float(frame)/fps;
        int n=samples;
        for(int j=0;j<n;j++){@autoreleasepool{
            for(auto m:models)m->items.clear();
            float u=(j+.5f)/n-.5f;
            float at=t+u*.477f/fps;
            scene(finalTime?filmTime(at):at);
            homepage=screen(texture0);alternate=screen(texture1);
            card0=stamp0?screen(stamp0):homepage;card1=stamp1?screen(stamp1):card0;
            F.misc=Q{(float)W,(float)SW,(float)j,(float)n};
            float dx=n==1?0:fmodf((j+.5f)*.75487766f,.999f)-.5f,dy=n==1?0:fmodf((j+.5f)*.56984029f,.999f)-.5f;
            F.post=Q{dx,dy,finalTime?filmTime(t):t,(float)frame};
            for(auto m:models)m->storeBuffers(gpu);
            auto cb=[queue commandBuffer];
            paint(cb,true);paint(cb,false);
            effect(cb,false);
            if(j==n-1)effect(cb,true);
            [cb commit];[cb waitUntilCompleted];
            if(cb.error){NSLog(@"%@",cb.error);return 3;}
        }}
        [out getBytes:buffer.data() bytesPerRow:W*4 fromRegion:MTLRegionMake2D(0,0,W,H) mipmapLevel:0];
        if(fwrite(buffer.data(),1,buffer.size(),stdout)!=buffer.size())return 4;
        if(i%60==0 || i==count-1)fprintf(stderr,"%.2f s elapsed | %d/%d | t %.2f\n",now(),i+1,count,t);
    }}
    return 0;
}}
