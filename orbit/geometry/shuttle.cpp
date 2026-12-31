// Independent short-time spectral dilation worker, all channels of a
// horizontal sound field share one phase correction per wave packet.
// Overlap-add with instantaneous-frequency phase propagation and phase
// locking around dominant bins. Ratio choices are integer or half-integer.
// Built by sh orbit/geometry/make.sh shuttle from the repository root.
#define PUBLIC extern "C" __attribute__((visibility("default")))
using F=float;
using V=F __attribute__((ext_vector_type(4)));
struct C {F x,y;};
static inline C mul(C a,C b){return {a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x};}
static inline C conj(C a){return {a.x,-a.y};}
static inline F root(F a){return __builtin_sqrtf(a);}
static inline F lo(F a,F b){return a<b?a:b;}
static inline F hi(F a,F b){return a>b?a:b;}
static inline C unit(C a){
    F n=a.x*a.x+a.y*a.y;
    if(n<1.e-29f)return {1,0};
    F s=1.f/root(n);
    return {a.x*s,a.y*s};
}
static inline F inner(V x,V y){V m=x*y;return (m.x+m.y)+(m.z+m.w);}
constexpr int L=1024,B=L/2+1;
static C roots[L],shift[B],raw[B];
static int rev[L],peaks[B];
static F tap[L],power[B],weight[L],mean[B],flat[B];
static unsigned seed;
static V p[L],q[L],lastP[B],lastQ[B];
extern "C" unsigned char __heap_base;
PUBLIC void *angles(){return roots;}
PUBLIC void *base(){return &__heap_base;}
static inline C expi(int j,int n){return roots[(j&(n-1))*(L/n)];}

static void transform(int n,bool inverse){
    for(int i=0;i<n;i++){
        int j=rev[i];
        if(i>=j)continue;
        V r=p[i],s=q[i];p[i]=p[j];q[i]=q[j];p[j]=r;q[j]=s;
    }
    for(int h=1;h<n;h*=2){
        int step=L/(h*2);
        for(int span=0;span<n;span+=h*2)for(int b=0;b<h;b++){
            int a=span+b,k=a+h;
            C z=roots[b*step];F y=inverse?-z.y:z.y;
            V r=p[k]*z.x-q[k]*y;
            V s=q[k]*z.x+p[k]*y;
            p[k]=p[a]-r;p[a]+=r;q[k]=q[a]-s;q[a]+=s;
        }
    }
}
static void set(int N,int hop){
    seed=38422u;
    int bits=0;
    while((1<<bits)<N)bits++;
    for(int j=0;j<N;j++){
        int u=j,v=0;
        for(int k=0;k<bits;k++){v=(v<<1)|(u&1);u>>=1;}
        rev[j]=v;
        tap[j]=.5f-.5f*expi(j,N).x;
        if(j<=N/2){lastP[j]=lastQ[j]=V{};power[j]=mean[j]=flat[j]=0;shift[j]={1,0};}
    }
    for(int i=0;i<hop;i++){
        F a=.0f;
        for(int j=i;j<N;j+=hop)a+=tap[j]*tap[j];
        weight[i]=1.f/(a*N);
    }
}
// Use cross-spectrum summed over all channels. In particular, a quiet
// W component must not make an audible stereo difference channel unstable.
static void wind(int N,int ha,int factor2,int reset){
    int last=N/2,num=0;
    F flux=0,old=0,now=0;
    for(int k=0;k<=last;k++){
        V x=p[k],y=q[k];
        C c=unit({inner(x,lastP[k])+inner(y,lastQ[k]),inner(y,lastP[k])-inner(x,lastQ[k])});
        lastP[k]=x;lastQ[k]=y;
        F a=inner(x,x)+inner(y,y);
        old+=power[k];now+=a;flux+=hi(0.f,a-power[k]);
        power[k]=a;
        mean[k]=.84f*mean[k]+.16f*a;
        C adv=shift[k];
        for(int j=2;j+2<=factor2;j+=2)adv=mul(adv,c);
        if(factor2&1){
            // Remove the expected bin rotation first to disambiguate the
            // square root for half-integer expansion ratios.
            C base=expi(-ha*k,N);
            C d=mul(c,conj(base));
            C half=unit({1.f+d.x,d.y});
            adv=mul(adv,mul(half,expi(-k*(ha/2),N)));
        }
        raw[k]=unit(adv);
    }
    bool attack=reset&&(old<1.e-6f||now>old*2.72f)&&(flux>.695f*now);
    for(int j=1;j<last;j++)if(power[j]>=power[j-1]&&power[j]>power[j+1]&&power[j]>2.e-7f)peaks[num++]=j;
    // In a smooth band there is no single oscillator to lock to. Avoid
    // turning broad spray, tearing and air rush into a pitched chorus.
    for(int k=0;k<=last;k++){
        F span=.0000001f,loudest=0;
        for(int j=(k<5?0:k-5);j<=(k+5>last?last:k+5);j++){
            span+=mean[j];loudest=hi(loudest,mean[j]);
        }
        F value=lo(1.f,hi(0.f,(.53f-loudest/span)*3.73f));
        value*=lo(1.f,hi(0.f,(k*48000.f/N-370.f)*.00097f));
        flat[k]+=(value-flat[k])*.29f;
    }
    int bin=0;
    for(int k=0;k<=last;k++){
        while(bin+1<num&&2*k>=peaks[bin]+peaks[bin+1])bin++;
        int id=(num&&__builtin_abs(peaks[bin]-k)<=3)?peaks[bin]:k;
        C z=attack?C{1,0}:raw[id];
        shift[k]=z;
        if(factor2>2){
            seed=1664525u*seed+1013904223u;
            int r=(int(seed>>22)-512);
            z=mul(z,roots[(int(r*flat[k]*.89f)+L)&(L-1)]);
        }
        V x=p[k],y=q[k];
        p[k]=x*z.x-y*z.y;
        q[k]=x*z.y+y*z.x;
        if(k>0&&k<last){p[N-k]=p[k];q[N-k]=-q[k];}
        else q[k]=V{};
    }
}
static inline V sample(const short*src,int i,int size,int count){
    if((unsigned)i>=(unsigned)size)return V{};
    return V{F(src[i]),F(src[i+size]),count==3?F(src[i+size*2]):.0f,.0f}*(1.f/32768.f);
}
static inline F energy(V a){return inner(a,a);}
static inline int min(int a,int b){return a<b?a:b;}
static inline int max(int a,int b){return a>b?a:b;}
static void contours(const short*src,V*out,int size,int count,int ratio2){
    // 2.5ms lookahead contour restores transient contrast after overlap-add.
    int total=size*ratio2/2;
    constexpr int h=64;
    F prev=1.f;
    for(int i=0;i<total;i+=h){
        F actual=.0f,reference=.0f;
        for(int j=max(0,i-52);j<min(total,i+h+112);j++){
            actual+=energy(out[j]);
            reference+=energy(sample(src,2*j/ratio2,size,count));
        }
        F scale=lo(1.67f,root((reference+.0000007f)/(actual+.0000007f)));
        F ratio=.192f+.808f*scale;
        if(reference<actual*.021f)ratio*=.367f;
        for(int j=i;j<min(total,i+h);j++)out[j]*=prev+(ratio-prev)*((j-i+1)*(1.f/h));
        prev=ratio;
    }
}
// Restore the leading edge of a sparse impact at its source clock index.
// Avoid a second copy in the stretched tail: detect the instant of high
// positive flux in the raw recording, and replace its core just once.
static void attacks(const short*src,V*out,int size,int count,int step){
    int last=-1024;
    F envelope=0;
    for(int j=0;j<size-48;j+=32){
        F energy0=.0f,top=.0f;
        int hit=j;
        for(int i=j;i<j+32;i++){
            F e=energy(sample(src,i,size,count));
            energy0+=e;
            if(e>top){top=e;hit=i;}
        }
        bool front=j>last+581&&energy0>.000712f&&energy0>envelope*6.7f&&top>.00021f;
        envelope+=(energy0-envelope)*(energy0>envelope?.63f:.081f);
        if(!front)continue;
        // Center the insert on the first local maximum.
        for(int i=j+32;i<min(j+152,size);i++){
            F e=energy(sample(src,i,size,count));
            if(e>top){top=e;hit=i;}
        }
        int a=hit*step/2;
        int h=step<5?98:139;
        for(int i=max(-h,-a);i<min(h*2,size*step/2-a);i++){
            F f=lo(1.f,hi(.0f,i<0?(i+h)/(F)h:((h*2)-i)/(h*1.27f)));
            f*=f*(3.f-2.f*f);
            V original=sample(src,hit+i,size,count);
            out[a+i]+=f*(original-out[a+i]);
        }
        last=hit;
    }
}
// Stochastic time-domain overlap-add. Each splice advances a nonuniform
// distance and a local correlation search aligns the wavefronts. All channels
// receive the same offset and complementary power crossfade.
static inline unsigned randomize(){
    seed=seed*1664525u+1013904223u;return seed>>9;
}
static void stitch(const short*src,V*out,int size,int count,int ratio2,int hop,int width){
    int total=size*ratio2/2;
    seed=321971;
    int end=0,last=0,former=0;
    while(end<total){
        int block=hop+(randomize()%hop);
        int cross=end?min(block*4/7,288):0;
        int center=end-cross;
        int target=(2*center-(block+cross)*(ratio2-2)/2)/ratio2;
        int selected=target;
        F gain=0;
        if(cross>0){
            F best=-1.e9f;
            F left=.000000001f;
            for(int i=0;i<cross;i+=5)left+=energy(out[center+i]);
            // Exclude contiguous copies: they progress faster than the
            // requested timebase and eventually force an audible backwards loop.
            for(int trial=0;trial<67;trial++){
                int lag=int(randomize()%(2*width))-width;
                int pos=target+lag;
                if(pos<1||pos+cross>=size||__builtin_abs(pos+cross-last)<19)continue;
                F right=.000000001f,match=0;
                for(int i=0;i<cross;i+=5){
                    V x=sample(src,pos+i,size,count);
                    right+=energy(x);match+=inner(x,out[center+i]);
                }
                F corr=match/root(left*right);
                F drift=F(lag)/width;
                F rank=corr-.138f*drift*drift-.21f*(__builtin_abs(pos-former)<41);
                if(rank>best){selected=pos;best=rank;gain=lo(.97f,hi(.0f,corr));}
            }
        }
        int stop=min(end+block,total);
        for(int j=center;j<stop;j++){
            V y=sample(src,selected+j-center,size,count);
            if(j<end){
                F a=F(j-center)/cross;
                a=a*a*(3.f-2.f*a);
                F b=1.f-a;
                y=(b*out[j]+a*y)/root(a*a+b*b+2.f*a*b*gain);
            }
            out[j]=y;
        }
        former=selected;last=selected+(stop-center);end=stop;
    }
    contours(src,out,size,count,ratio2);
    if(count==3)attacks(src,out,size,count,ratio2);
}
PUBLIC int run(short *src,V *out,int size,int count,int N,int ha,int step,int reset){
    if(N>1024){stitch(src,out,size,count,step,ha,N-1024);return 0;}
    if((N!=1024&&N!=512)||ha*step%2||step<2||step>12||ha*step>N)return 1;
    int total=size*step/2,hs=ha*step/2;
    set(N,hs);
    for(int i=0;i<total;i++)out[i]=V{};
    int preroll=(N/2+hs-1)/hs;
    for(int frame=-preroll;frame*hs<total+N/2;frame++){
        int start=frame*ha-N/2,dest=frame*hs-N/2;
        for(int j=0;j<N;j++){
            p[j]=sample(src,start+j,size,count)*tap[j];q[j]=V{};
        }
        transform(N,false);
        wind(N,ha,step,reset);
        transform(N,true);
        for(int j=max(0,-dest);j<min(N,total-dest);j++)
            out[j+dest]+=p[j]*(tap[j]*weight[j%hs]);
    }
    if(reset||step>2)contours(src,out,size,count,step);
    if(reset)attacks(src,out,size,count,step);
    return 0;
}
