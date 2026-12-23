#import <Foundation/Foundation.h>
#import <Metal/Metal.h>
#import <MetalKit/MetalKit.h>
#include "model.h"
#include "motion.h"
#include <chrono>
id<MTLDevice> gpu;
id<MTLCommandQueue> queue;
id<MTLLibrary> lib;
id<MTLRenderPipelineState> shadowPass,scenePass;
id<MTLComputePipelineState> blurPass,finish;
id<MTLDepthStencilState> zstate;
id<MTLTexture> atlas,type,glyph,valid,invalid,depth,color,shadowMap,acc,out;
int W,SW;
auto t0=std::chrono::steady_clock::now();
double now(){return std::chrono::duration<double>(std::chrono::steady_clock::now()-t0).count();}
id<MTLTexture> load(NSString *path){
    MTKTextureLoader *loader=[[MTKTextureLoader alloc]initWithDevice:gpu];
    NSError *e=nil;
    auto tex=[loader newTextureWithContentsOfURL:[NSURL fileURLWithPath:path] options:@{MTKTextureLoaderOptionSRGB:@NO,MTKTextureLoaderOptionGenerateMipmaps:@YES,MTKTextureLoaderOptionOrigin:MTKTextureLoaderOriginTopLeft} error:&e];
    if(!tex){NSLog(@"%@",e);exit(2);}
    return tex;
}
id<MTLTexture> make(int n,MTLPixelFormat fmt,bool render,bool shared=false){
    auto td=[MTLTextureDescriptor texture2DDescriptorWithPixelFormat:fmt width:n height:n mipmapped:NO];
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
    shadowMap=make(SW,MTLPixelFormatDepth32Float,true);
    depth=make(W,MTLPixelFormatDepth32Float,true);
    color=make(W,MTLPixelFormatRGBA16Float,true);
    acc=make(W,MTLPixelFormatRGBA16Float,false);
    out=make(W,MTLPixelFormatRGBA8Unorm,false,true);
    glyph=load(@"work/glyph.png");type=load(@"work/type.png");
    valid=load(@"capture/valid4.png");invalid=load(@"capture/reject4.png");
    meshes();loadData();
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
        d.colorAttachments[0].clearColor=MTLClearColorMake(.009,.022,.023,0.);
        d.colorAttachments[0].storeAction=MTLStoreActionStore;
    }
    auto enc=[cb renderCommandEncoderWithDescriptor:d];
    [enc setRenderPipelineState:light?shadowPass:scenePass];
    [enc setDepthStencilState:zstate];
    [enc setVertexBytes:&F length:sizeof(F) atIndex:2];
    if(!light){
        [enc setFragmentBytes:&F length:sizeof(F) atIndex:0];
        [enc setFragmentTexture:shadowMap atIndex:0];
        [enc setFragmentTexture:glyph atIndex:1];[enc setFragmentTexture:valid atIndex:2];[enc setFragmentTexture:invalid atIndex:3];
        [enc setFragmentTexture:type atIndex:4];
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
    [enc dispatchThreads:MTLSizeMake(W,W,1) threadsPerThreadgroup:MTLSizeMake(16,16,1)];
    [enc endEncoding];
}
int main(int argc,char**argv){@autoreleasepool{
    if(argc<6){fprintf(stderr,"render px samples fps startFrame count [step]\n");return 1;}
    W=atoi(argv[1]);int samples=atoi(argv[2]),fps=atoi(argv[3]),start=atoi(argv[4]),count=atoi(argv[5]),step=argc>6?atoi(argv[6]):1;
    prepare();
    fprintf(stderr,"Ready in %.2fs\n",now());
    std::vector<unsigned char> buffer(W*W*4);
    for(int i=0;i<count;i++){@autoreleasepool{
        int frame=start+i*step;
        float t=float(frame)/fps;
        int n=(t>10.7f&&t<15.45f)?std::min(samples,12):samples;
        for(int j=0;j<n;j++){@autoreleasepool{
            for(auto m:models)m->items.clear();
            float u=(j+.5f)/n-.5f;
            scene(t+u*.55f/fps);
            F.misc=Q{(float)W,(float)SW,(float)j,(float)n};
            float dx=n==1?0:fmodf((j+.5f)*.75487766f,.999f)-.5f,dy=n==1?0:fmodf((j+.5f)*.56984029f,.999f)-.5f;
            F.post=Q{dx,dy,t,(float)frame};
            for(auto m:models)m->storeBuffers(gpu);
            auto cb=[queue commandBuffer];
            paint(cb,true);paint(cb,false);
            effect(cb,false);
            if(j==n-1)effect(cb,true);
            [cb commit];[cb waitUntilCompleted];
            if(cb.error){NSLog(@"%@",cb.error);return 3;}
        }}
        [out getBytes:buffer.data() bytesPerRow:W*4 fromRegion:MTLRegionMake2D(0,0,W,W) mipmapLevel:0];
        if(fwrite(buffer.data(),1,buffer.size(),stdout)!=buffer.size())return 4;
        if(i%10==0 || i==count-1)fprintf(stderr,"%.2f s elapsed | %d/%d | t %.2f\n",now(),i+1,count,t);
    }}
    return 0;
}}
