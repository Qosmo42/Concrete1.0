// Freestanding density surface reconstruction for the orbit viewer.
// A material point carries a reference coordinate and a physical radius.
// A dual cell contributes one vertex, shared by every incident quad.
// The isovalue follows a volume quantile of the current density field.
using uint=unsigned;
using V=float __attribute__((vector_size(16)));
#define EX extern "C" __attribute__((visibility("default")))
static inline float high(float a,float b){return a>b?a:b;}
static inline float low(float a,float b){return a<b?a:b;}
static inline float clamp(float a,float b,float c){return high(b,low(c,a));}
static inline float sqrt(float a){return __builtin_sqrtf(a);}
static inline int floor(float a){return int(__builtin_floorf(a));}
static constexpr int samples=34000,capacity=3240000,maxFaces=260000,maxVertices=176000,plane=72200;
static V points[samples],rest[samples],field[capacity+4];
// Occupied scan lines of the previous frame. Store their flat offsets
// so a change in any of the three grid dimensions is harmless.
static constexpr int lines=131072;
static int start[lines],stop[lines],spanX,spanRows;
static inline int minInt(int a,int b){return a<b?a:b;}
static inline int maxInt(int a,int b){return a>b?a:b;}
static float P[maxVertices*3],N[maxVertices*3],C[maxVertices*3];
static uint idx[maxFaces*6],map[plane*2],bins[1024];
static int nv,nf;
static float iso;
static constexpr int crustMax=810000,extent=224;
static float wet[samples],crust[crustMax*3];
static float dab[crustMax];
using Mask=unsigned long long;
static Mask profile[extent*extent];
static int sx,sy,sz;
static V origin;
static float rate;
EX void* soak(){return wet;}
EX void* shells(){return crust;}
EX void* trace(){return dab;}
EX int maxCrust(){return crustMax;}
EX void* particles(){return points;}
EX void* markers(){return rest;}
EX void* positions(){return P;}
EX void* normals(){return N;}
EX void* material(){return C;}
EX void* indices(){return idx;}
EX int maxP(){return maxVertices;}
EX int maxI(){return maxFaces*6;}
EX int triangles(){return nf*2;}
EX float density(){return iso;}
inline int corner(float w){return int(w>iso);}
inline int tile(int a){return a<0?a+plane*2:a;}
inline void quad(int a,int b,int c,bool flip){
    if(flip){int t=b;b=c;c=t;}
    uint w=map[tile(a-b)],x=map[tile(a-b-c)],y=map[tile(a-c)],z=nv;
    uint* dst=idx+nf*6;
    dst[0]=z;dst[1]=w;dst[2]=x;dst[3]=z;dst[4]=x;dst[5]=y;
    ++nf;
}
// Interpolate a scalar crossing, with its material-space pullback.
inline void edge(float u,float w,int axis,int bits,V& sum,float& amount){
    if((u>iso)==(w>iso))return;
    float t=(iso-u)/(w-u);
    V p={float(bits&1),float((bits>>1)&1),float(bits>>2),0.f};
    p[axis]=t;sum+=p;amount+=1.f;
}
EX int reconstruct(int count,float step,float target,float width,float gap,float die,float advect){
    nv=0;nf=0;
    if(count<1||count>samples||step<=0.f)return -1;
    V a=points[0],b=a;
    float radius=0.f;
    for(int j=0;j<count;j++){
        V p=points[j];radius=high(radius,p[3]);
        for(int k=0;k<3;k++){a[k]=low(a[k],p[k]);b[k]=high(b[k],p[k]);}
    }
    if(!radius)return -2;
    int nx=0,ny=0,nz=0;
    V base={};
    for(int attempt=0;attempt<30;++attempt){
        float pad=radius*width*1.52f+3.1f*step;
        for(int k=0;k<3;k++)base[k]=float(floor((a[k]-pad)/step))*step;
        nx=int((b[0]-base[0]+pad)/step)+2;
        ny=int((b[1]-base[1]+pad)/step)+2;
        nz=int((b[2]-base[2]+pad)/step)+2;
        if(nx*ny<plane&&ny*nz<=lines&&float(nx)*ny*nz<capacity)break;
        if(attempt==29)return -3;
        step*=1.086f;
    }
    sx=nx;sy=ny;sz=nz;origin=base;rate=1.f/step;
    int layer=nx*ny;
    for(int j=0;j<spanRows;j++){
        V* row=field+j*spanX;
        for(int x=start[j];x<=stop[j];x++)row[x]=V{};
    }
    spanX=nx;spanRows=ny*nz;
    for(int j=0;j<spanRows;j++){start[j]=nx;stop[j]=-1;}
    // Normalize broad kernels. Their support changes with the material
    // and so does the sum of all contributing samples. Without this the
    // density histogram saturates, changing apparent filling volume.
    float r0=width<=3.142f?1.f:2.939f/width;
    float mass=r0*r0*r0;
    float inv=1.f/step;
    struct Kernel{
        V g,disp;
        float xr,zr,u,v,up,lo;
        int x0,x1,y0,y1,z0,z1;
    };
    static Kernel kernels[samples];
    for(int j=0;j<count;j++){
        V p=points[j];
        // Paste leaving the cup spreads along the edge and clings to
        // shards below it. Widen the azimuthal support and skew the
        // lower half downwards. Correct the kernel mass for its Jacobian.
        float rr=high(.00001f,p[0]*p[0]+p[2]*p[2]);
        float radial=sqrt(rr);
        float xr=p[0]/radial,zr=p[2]/radial;
        float walk=radial-sqrt(rest[j][0]*rest[j][0]+rest[j][2]*rest[j][2]);
        float shear=clamp((walk-1.76f)*.087f,0.f,1.f);
        shear=shear*shear*(3.f-2.f*shear);
        float outer=clamp((radial/die-.419f)*1.89f,0.f,1.f);
        float rim=outer*shear*(die>36.f?1.f:.454f);
        float across=1.f+rim*0.397f,along=1.f+rim*0.164f;
        float upper=1.f-rim*0.206f,lower=1.f+rim*0.307f;
        float r=p[3]*width*inv;
        float d=1.f/(r*r);
        float u=d/(across*across),v=d/(along*along)-u;
        float up=d/(upper*upper),lo=d/(lower*lower);
        V disp=rest[j]-p;disp[3]=1.f;
        disp*=mass*2.f/((upper+lower)*across*along);
        V g=(p-base)*inv;
        g[1]-=r*rim*0.131f;
        int x0=int(g[0]-r*across)+1,x1=int(g[0]+r*across);
        int y0=int(g[1]-r*lower)+1,y1=int(g[1]+r*upper);
        int z0=int(g[2]-r*across)+1,z1=int(g[2]+r*across);
        kernels[j]={g,disp,xr,zr,u,v,up,lo,x0,x1,y0,y1,z0,z1};
    }
    // Accumulate in narrow slabs; samples hitting a common cell retain
    // their original order. Keep a working set near the CPU cache size.
    for(int zz=0;zz<nz;zz+=4)for(int j=0;j<count;j++){
        const Kernel& k=kernels[j];
        if(k.z0>zz+3||k.z1<zz)continue;
        const auto& [g,disp,xr,zr,u,v,up,lo,x0,x1,y0,y1,z0,z1]=k;
        int end=minInt(zz+3,z1);
        for(int z=maxInt(z0,zz);z<=end;z++){
            float dz=z-g[2],wz=1.f-u*dz*dz;
            if(wz<=0.f)continue;
            // At constant z the x component of the quadratic is shared
            // by every y in the support. Evaluate the two terms once in
            // four-wide blocks, preserving the subtraction order.
            float reach=sqrt(wz/u)+.001f;
            int left=maxInt(x0,int(g[0]-reach)),right=minInt(x1,int(g[0]+reach));
            if(left>right)continue;
            V X[128],Z[128];
            if(right-left>=512)return -4;
            V dx=V{0,1,2,3}+(float(left)-g[0]);
            for(int col=left,l=0;col<=right;col+=4,l++){
                V dr=xr*dx+zr*dz;
                X[l]=u*dx*dx;Z[l]=v*dr*dr;
                dx+=4.f;
            }
            for(int y=y0;y<=y1;y++){
                float dy=y-g[1],wy=wz-(dy<0.f?lo:up)*dy*dy;
                if(wy<=0.f)continue;
                int from=left,to=right;
                int scan=z*ny+y;
                start[scan]=minInt(start[scan],from);
                stop[scan]=maxInt(stop[scan],to);
                V* row=field+scan*nx;
                // Four x samples per iteration. The broad support leaves
                // a padded border. The three trailing lanes are clamped
                // to zero outside the positive kernel.
                for(int x=from,l=0;x<=to;x+=4,l++){
                    V m=wy-X[l]-Z[l];
                    V t=__builtin_wasm_pmax_f32x4(V{},m);
                    V f=t*t*t;
                    row[x]+=disp*f[0];row[x+1]+=disp*f[1];
                    row[x+2]+=disp*f[2];row[x+3]+=disp*f[3];
                }

            }
        }
    }
    for(int i=0;i<1024;i++)bins[i]=0;
    for(int j=0;j<spanRows;j++){
        V* row=field+j*nx;
        for(int x=start[j];x<=stop[j];x++){
            float a=row[x][3];
            if(a>.005f)bins[int(low(1023.f,a*384.f))]++;
        }
    }
    float missing=target/(step*step*step);iso=.38f;
    for(int k=1023;k>0;--k){
        if(bins[k]&&missing<=bins[k]){
            iso=(k+1.f-missing/bins[k])/384.f;break;
        }
        missing-=bins[k];
    }
    iso=clamp(iso,.19f,1.75f);
    int jump[8]={0,1,nx,nx+1,layer,layer+1,layer+nx,layer+nx+1};
    float border=die*die;
    for(int z=1;z<nz-2;z++){
        for(int y=1;y<ny-2;y++){
            int j=z*ny+y;
            V* line=field+j*nx;
            int from=maxInt(1,minInt(minInt(start[j],start[j+1]),minInt(start[j+ny],start[j+ny+1]))-1);
            int to=minInt(nx-3,maxInt(maxInt(stop[j],stop[j+1]),maxInt(stop[j+ny],stop[j+ny+1])));
            for(int x=from;x<=to;x++){
                V* p=line+x;
                float u=p[0][3],v=p[1][3],w=p[nx][3],h=p[nx+1][3],
                    r=p[layer][3],j=p[layer+1][3],l=p[layer+nx][3],m=p[layer+nx+1][3];
                int side=corner(u);
                int used=side+corner(v)+corner(w)+corner(h)+corner(r)+corner(j)+corner(l)+corner(m);
                if(!used||used==8)continue;
                if(nv>=maxVertices||nf>maxFaces-3)return -4;
                int cell=(z&1)*plane+y*nx+x;
                map[cell]=nv;
                if(side!=corner(v))quad(cell,nx,plane,!side);
                if(side!=corner(w))quad(cell,plane,1,!side);
                if(side!=corner(r))quad(cell,1,nx,!side);
                V center={};float weight=0.f;
                edge(u,v,0,0,center,weight);edge(w,h,0,2,center,weight);
                edge(r,j,0,4,center,weight);edge(l,m,0,6,center,weight);
                edge(u,w,1,0,center,weight);edge(v,h,1,1,center,weight);
                edge(r,l,1,4,center,weight);edge(j,m,1,5,center,weight);
                edge(u,r,2,0,center,weight);edge(v,j,2,1,center,weight);
                edge(w,l,2,2,center,weight);edge(h,m,2,3,center,weight);
                center*=1.f/weight;
                V grad={},coord={};
                for(int i=0;i<8;i++){
                    V* q=p+jump[i];
                    float f=(i&1?center[0]:1.f-center[0])*(i&2?center[1]:1.f-center[1])*(i&4?center[2]:1.f-center[2]);
                    grad[0]+=(q[-1][3]-q[1][3])*f;
                    grad[1]+=(q[-nx][3]-q[nx][3])*f;
                    grad[2]+=(q[-layer][3]-q[layer][3])*f;
                    coord+=q[0]*f;
                }
                V cellPos={float(x),float(y),float(z),0};
                V point=base+(cellPos+center)*step;
                float rr=point[0]*point[0]+point[2]*point[2];
                if(point[1]<.003f)point[1]=.003f;
                if(point[1]>gap-.003f&&rr<border){
                    float radial=sqrt(rr);
                    if(die-radial<point[1]-gap&&radial>die-4.f){
                        float scale=(die+.004f)/radial;
                        point[0]*=scale;point[2]*=scale;
                    }else point[1]=gap-.003f;
                }
                coord=point+coord*(advect/high(.001f,coord[3]));
                float il=1.f/sqrt(high(1.e-18f,grad[0]*grad[0]+grad[1]*grad[1]+grad[2]*grad[2]));
                for(int k=0;k<3;k++){
                    P[3*nv+k]=point[k];N[3*nv+k]=grad[k]*il;C[3*nv+k]=coord[k];
                }
                nv++;
            }
        }
    }
    // A dual surface shrinks slightly at curved corners. Measure the
    // volume of the closed triangle mesh (divergence theorem), then take
    // a bounded Newton step along its normal. The Jacobian uses the actual
    // normals of the interpolant, followed by support projection.
    for(int correction=0;correction<(width>3.142f?3:1);correction++){
    double vol6=0.,slope6=0.;
    for(int i=0;i<nf*6;i+=3){
        uint a=3*idx[i],b=3*idx[i+1],c=3*idx[i+2];
        float x=P[b]-P[a],y=P[b+1]-P[a+1],z=P[b+2]-P[a+2];
        float u=P[c]-P[a],v=P[c+1]-P[a+1],w=P[c+2]-P[a+2];
        float A=y*w-z*v,B=z*u-x*w,D=x*v-y*u;
        vol6+=P[a]*A+P[a+1]*B+P[a+2]*D;
        slope6+=(N[a]+N[b]+N[c])*A+(N[a+1]+N[b+1]+N[c+1])*B+(N[a+2]+N[b+2]+N[c+2])*D;
    }
    float off=slope6>1.?clamp(float((6.*target-vol6)/slope6),-.16f*step,.16f*step):0.f;
    for(int j=0;j<3*nv;j+=3){
        float x=P[j]+off*N[j],y=high(.003f,P[j+1]+off*N[j+1]),z=P[j+2]+off*N[j+2];
        float rr=x*x+z*z;
        if(rr<border&&y>gap-.003f){
            float r=sqrt(rr);
            if(die-r<y-gap&&r>die-4.f){
                float scale=(die+.004f)/r;x*=scale;z*=scale;
            }else y=gap-.003f;
        }
        P[j]=x;P[j+1]=y;P[j+2]=z;
        C[j]+=off*N[j];C[j+1]+=off*N[j+1];C[j+2]+=off*N[j+2];
    }
        if(off<.0001f&&off>-.0001f)break;
    }
    return nv;
}


// Remaining paste fraction at a nut centre or on a piece of chocolate.
// The same interpolant supplies contact transfer and the exposed surface.
static inline float coverage(float X,float Y,float Z){
    float x=(X-origin[0])*rate,y=(Y-origin[1])*rate,z=(Z-origin[2])*rate;
    int i=floor(x),j=floor(y),k=floor(z);
    if(i<0||i>=sx-1||j<0||j>=sy-1||k<0||k>=sz-1)return 0.f;
    int plane=sx*sy;
    V *p=field+k*plane+j*sx+i;
    x-=i;y-=j;z-=k;
    float a=(p[0][3]*(1-x)+p[1][3]*x)*(1-y)+(p[sx][3]*(1-x)+p[sx+1][3]*x)*y;
    p+=plane;
    float b=(p[0][3]*(1-x)+p[1][3]*x)*(1-y)+(p[sx][3]*(1-x)+p[sx+1][3]*x)*y;
    return (a*(1-z)+b*z)/iso;
}
static inline float curve(float v){v=clamp(v,0.f,1.f);return v*v*(3.f-2.f*v);}
static inline int cell(float x){return int(x*1.365f+extent*.5f);}
static inline float slope(Mask mask,Mask limit,float y){
    mask&=limit;
    // Smooth settlement across empty cells, ignoring distant surfaces.
    float h=mask?(63-__builtin_clzll(mask))*.82f:0.f;
    float space=high(0.f,y-h);
    return low(1.71f,space+.03f)*curve((3.83f-space)*.42f);
}
EX int contact(int n,int body,float collapse,float ease){
    if(n<1||n>samples||body<0||body>crustMax)return -1;
    for(int i=0;i<n;i++){
        const auto& q=points[i];
        wet[i]=coverage(q[0],q[1],q[2]);
    }
    for(int j=0;j<extent*extent;j++)profile[j]=0;
    for(int j=0;j<body;j++){
        float x=crust[3*j],y=crust[3*j+1],z=crust[3*j+2];
        int a=cell(x),b=cell(z),h=int(y/.82f+.5f);
        if(a>=0&&a<extent&&b>=0&&b<extent&&h>=0&&h<64)profile[b*extent+a]|=Mask(1)<<h;
        dab[j]=coverage(x,y,z);
    }
    if(collapse<=0.f)return 0;
    // Let downward-facing material sag into narrow gaps in the crust.
    // Do not pull the upper skin down with it, or grow long liquid drips.
    const float relax=.883f*collapse*(1.f+.16f*ease);
    for(int j=0;j<3*nv;j+=3){
        float weight=curve((.137f-N[j+1])*1.16f);
        if(weight<.0001f)continue;
        float X=P[j]*1.365f+extent*.5f-.5f,Z=P[j+2]*1.365f+extent*.5f-.5f;
        int a=floor(X),b=floor(Z);
        if(a<0||a>=extent-1||b<0||b>=extent-1)continue;
        float y=P[j+1];
        int h=int(clamp((y+.27f)/.82f+1.f,1.f,63.f));
        Mask limit=(Mask(1)<<h)-1;
        Mask *p=profile+b*extent+a;
        float u=X-a,v=Z-b;
        float d=(slope(p[0],limit,y)*(1-u)+slope(p[1],limit,y)*u)*(1-v)
               +(slope(p[extent],limit,y)*(1-u)+slope(p[extent+1],limit,y)*u)*v;
        float shift=relax*weight*d;
        P[j+1]=high(.003f,y-shift);
        C[j+1]-=.23f*shift;
    }
    return 1;
}
