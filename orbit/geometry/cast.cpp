// Skinning a moulded soft candy in the chamber. Coordinates are
// displacements from the original material samples. Every candy shares
// the same local projection weights, including the mould face details.
#define EX extern "C" __attribute__((visibility("default")))
using F=float;
using I=unsigned;
using H=unsigned short;
using S=short;
using V=F __attribute__((vector_size(16)));
static constexpr int nMesh=16000,nBear=54,nFace=33000,max=nMesh*nBear;
constexpr int maxSites=54000,maxFit=12;
static F world[max*3],P[max*3],N[max*3],W[nMesh*maxFit];
static V norm[max],displace[maxSites];
static H A[nMesh*maxFit],faces[nFace*3];
static S low[maxSites*3],high[maxSites*3];
EX void* top(){return high;}
EX void* bottom(){return low;}
EX void* ref(){return world;}
EX void* weights(){return W;}
EX void* basis(){return A;}
EX void* index(){return faces;}
EX void* positions(){return P;}
EX void* normals(){return N;}
static V point(int v){return V{P[v*3],P[v*3+1],P[v*3+2],0.f};}
static V cross(V a,V b){
    return V{a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0],0.f};
}
EX int draw(int count,int sites,int mesh,int nfit,int nf,F scale,F w,F rad,F base,F gap){
    if(count>nBear||mesh>nMesh||nfit>maxFit||sites*count>maxSites||nf>nFace)return -1;
    for(int i=0;i<count*sites;i++){
        V t={};
        for(int j=0;j<3;j++)t[j]=(low[3*i+j]+w*(high[3*i+j]-low[3*i+j]))*scale;
        displace[i]=t;
    }
    for(int i=0;i<count;i++){
        V* delta=displace+i*sites;int first=i*mesh;
        for(int j=0;j<mesh;j++){
            int id=first+j,k=j*nfit;V t={};
            for(int s=0;s<nfit;s++)t+=delta[A[k+s]]*W[k+s];
            int l=id*3;
            F x=world[l]+t[0],y=world[l+1]+t[1],z=world[l+2]+t[2];
            F r=x*x+z*z;
            if(r>rad*rad){F f=rad/__builtin_sqrtf(r);x*=f;z*=f;}
            P[l]=x;P[l+1]=y<base?base:(y>gap?gap:y);P[l+2]=z;
            norm[id]=V{};
        }
        for(int j=0;j<3*nf;j+=3){
            int a=faces[j]+first,b=faces[j+1]+first,c=faces[j+2]+first;
            V r=point(a);
            V t=cross(point(b)-r,point(c)-r);
            norm[a]+=t;norm[b]+=t;norm[c]+=t;
        }
        for(int j=0;j<mesh;j++){
            int a=j+first;V g=norm[a];
            F k=1.f/__builtin_sqrtf(g[0]*g[0]+g[1]*g[1]+g[2]*g[2]+1.e-20f);
            N[a*3]=g[0]*k;N[a*3+1]=g[1]*k;N[a*3+2]=g[2]*k;
        }
    }
    return 1;
}
