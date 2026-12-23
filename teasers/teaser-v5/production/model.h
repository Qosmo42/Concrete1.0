#pragma once
#include <simd/simd.h>
#include <vector>
#include <cmath>
#include <array>
#include <cstdio>
#include <algorithm>
using namespace simd;
using V=float3;
using Q=float4;
constexpr float PI=M_PI, tau=2*PI;
const V X={1,0,0},Y={0,1,0},Z={0,0,1},O={0,0,0};
Q v4(V v,float w=0){return make_float4(v,w);}
V radial(float a){return X*sinf(a)-Y*cosf(a);}
V tanx(float a){return X*cosf(a)+Y*sinf(a);}
float clamp1(float t){return std::min(1.f,std::max(0.f,t));}
float sat(float a,float b,float v){return clamp1((v-a)/(b-a));}
float S(float a,float b,float v){float t=sat(a,b,v);return t*t*(3-2*t);}
float E(float a,float b,float v){float t=sat(a,b,v);return t*t*t*(10+t*(-15+6*t));}
float lerp(float a,float b,float u){return a+(b-a)*u;}
float spline(float t,std::initializer_list<std::pair<float,float>> keys){
    auto p=keys.begin(),end=keys.end()-1;
    if(t<=p->first)return p->second;
    if(t>=end->first)return end->second;
    while(t>p[1].first)p++;
    auto tangent=[&](auto k)->float{
        if(k==keys.begin()||k==end) return 0;
        float d0=(k[0].second-k[-1].second)/(k[0].first-k[-1].first),d1=(k[1].second-k[0].second)/(k[1].first-k[0].first);
        if(d0*d1<=0)return 0;
        return 2*d0*d1/(d0+d1);
    };
    float dt=p[1].first-p->first, a=(t-p->first)/dt;
    return lerp(p->second,p[1].second,a*a*(3-2*a))+dt*a*(1-a)*((1-a)*tangent(p)-a*tangent(p+1));
}
struct Frame { Q cam,rt,up,fw,light,sc,lx,ly,misc,paper,logo,post,canvas,pointer,signals,accent; } F;
struct Vertex { V p,n; };
struct Obj { Q x,y,z,p,data; };
struct Mesh {
    std::vector<Vertex> verts;
    std::vector<uint32_t> idx;
    std::vector<Obj> items;
    id<MTLBuffer> vb,ib,obs;
    size_t cap=0;
    void strip(int a,int b,int n) {
        for(int i=0;i<n;i++){
            int j=(i+1)%n;
            for(int k:{a+i,a+j,b+i,b+i,a+j,b+j})idx.push_back(k);
        }
    }
    void ring(float r,float z,float nr,float nz,int n,float corner=0) {
        int b=(int)verts.size();
        for(int i=0;i<n;i++){
            float a=tau*i/n;
            V c=O;
            if(corner>0){
                int steps=n/4,side=i/steps;
                a=(side+float(i%steps)/(steps-1))*PI*.5f;
                float mid=(side+.5f)*PI*.5f;
                c=V{cosf(mid),sinf(mid),0}*(1-corner)*sqrtf(2.f);
            }
            V dir={cosf(a),sinf(a),0};
            verts.push_back({c+dir*r+Z*z,dir*nr+Z*nz});
        }
        if(b) strip(b-n,b,n);
    }
    void solid(int n,float corner,float bevel,int steps){
        float r=corner>0?corner:1;
        for(float s:{-1.f,1.f}){
            if(s<0)ring(0,-1,0,-1,n);
            for(int i=0;i<=steps;i++){
                float a=(s<0? steps-i:i)*PI*.5f/steps;
                ring(r-bevel+bevel*cosf(a),s*(1-bevel+bevel*sinf(a)),cosf(a),s*sinf(a),n,corner);
            }
            if(s>0)ring(0,1,0,1,n);
        }
        if(corner>0){
            // The flat center square of each radiused plate.
            int m=(int)verts.size();
            for(int side=0;side<2;side++){
                int h=(int)verts.size();
                float s=side?1.f:-1.f;
                for(V c:{X+Y,Y-X,-X-Y,X-Y})verts.push_back({c*(1-corner)+Z*s,Z*s});
                for(int j:{0,1,2,0,2,3})idx.push_back(h+j);
            }
        }
    }
    void sphere(int n,int k){
        for(int i=0;i<=k;i++){
            float a=(float(i)/k-.5f)*PI;
            ring(cosf(a),sinf(a),cosf(a),sinf(a),n);
        }
    }
    void storeBuffers(id<MTLDevice> gpu){
        if(!vb){
            vb=[gpu newBufferWithBytes:verts.data() length:sizeof(Vertex)*verts.size() options:MTLResourceStorageModeShared];
            ib=[gpu newBufferWithBytes:idx.data() length:sizeof(uint32_t)*idx.size() options:MTLResourceStorageModeShared];
        }
        if(items.size()>cap){
            cap=items.size()+400;
            obs=[gpu newBufferWithLength:cap*sizeof(Obj) options:MTLResourceStorageModeShared];
        }
        if(!items.empty()) memcpy(obs.contents,items.data(),items.size()*sizeof(Obj));
    }
    void draw(id<MTLRenderCommandEncoder> enc){
        if(items.empty())return;
        [enc setVertexBuffer:vb offset:0 atIndex:0];
        [enc setVertexBuffer:obs offset:0 atIndex:1];
        [enc drawIndexedPrimitives:MTLPrimitiveTypeTriangle indexCount:idx.size() indexType:MTLIndexTypeUInt32 indexBuffer:ib indexBufferOffset:0 instanceCount:items.size()];
    }
};

Mesh shell,decker,kcap,faceplate,hinge,touch,tile,stud,ball,flat,silk,thread,stem,tip,bead,roundHalo,coin,finial,wireArc,lozenge;
std::array<Mesh*,20> models={&shell,&decker,&kcap,&faceplate,&hinge,&touch,&coin,&finial,&lozenge,&wireArc,&tile,&stud,&ball,&silk,&thread,&stem,&tip,&bead,&roundHalo,&flat};
void tubeMesh(Mesh&m,int n,int k){
    for(int i=0;i<=k;i++)m.ring(1.f,float(i)/k,1.f,0.f,n);
}
void meshes(){
    shell.solid(112,.048,.010,6);
    decker.solid(96,.049,.011,5);
    faceplate.solid(100,.046,.004,4);
    kcap.solid(28,.204,.099,3);
    touch.solid(72,.055,.014,3);
    hinge.solid(64,0,.06,3);
    for(int i=0;i<=10;i++){
        float s=i*PI/5;
        roundHalo.ring(1+.033f*cosf(s),.033f*sinf(s),cosf(s),sinf(s),80);
    }
    coin.solid(112,0,.145,8);
    for(int i=0;i<=12;i++){
        float s=i*PI/6;
        wireArc.ring(1+.0125f*cosf(s),.0125f*sinf(s),cosf(s),sinf(s),160);
    }
    // Low, fluted cones indicate collapsed binary subtrees.
    finial.ring(0,-1,0,-1,32);
    finial.ring(.91f,-1,0,-1,32);
    finial.ring(1,-.91f,.95f,-.11f,32);
    finial.ring(.975f,-.80f,.9165f,.4f,32);
    finial.ring(.15f,.878f,.906f,.425f,32);
    finial.ring(.003f,1,.32f,.92f,32);
    lozenge.solid(24,.37,.13,3);
    tile.solid(44,.17,.065,4);stud.sphere(32,18);ball.sphere(80,45);bead.sphere(12,8);
    tip.solid(12,.18,.13,2);
    tubeMesh(silk,5,6);tubeMesh(thread,8,13);tubeMesh(stem,14,36);
    flat.verts={{X+Y,Z},{Y-X,Z},{-X-Y,Z},{X-Y,Z}};flat.idx={0,1,2,0,2,3};
}
void camera(float t,V target,float phi,float el,float roll,float width,float k,float aperture,V shadow,float span,V sun){
    V back=radial(phi)*cosf(el)+Z*sinf(el);
    V right=tanx(phi),up=cross(back,right);
    V side=right*cosf(roll)+up*sinf(roll), vertical=up*cosf(roll)-right*sinf(roll);
    float focus=width*k;
    F.cam=v4(target+focus*back,t);
    F.rt=v4(side,k);
    F.up=v4(vertical,focus);
    F.fw=v4(-back,aperture);
    V light=normalize(sun),lx=normalize(cross(Z,light)),ly=cross(light,lx);
    F.light=v4(light,span);
    F.lx=v4(lx);F.ly=v4(ly);
    F.sc=v4(shadow);
}
