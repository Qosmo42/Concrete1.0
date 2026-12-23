#pragma once
// The two roots sit independently under the public key. Z is height. X and Y span the forest.
float T,flatten,showHome,slim,opened,group;
const float stateless=34.f,capZ=72.f;
const V publicKey={0,0,88.85f};
float pulse(float time,float h=.2f){return expf(-powf(time/h,2));}
V morph(V a,V b,float n){return a+(b-a)*n;}
V onCurve(V a,V b,float s){
    float u=s*s*(3-2*s);
    V p=morph(a,b,u);p.z=lerp(a.z,b.z,s);
    return p;
}
void node(V p,float r,float shade,float label=-1,int kind=0,float intensity=0){
    if(r<.004f)return;
    r*=1.f+.26f*S(33.f,82.f,F.up.w/F.rt.w);
    if(r<.185f)r*=1.f+.26f*S(18.f,64.f,F.up.w/F.rt.w);
    Mesh& m=kind==1?tip:kind==2?tile:r<.16f?bead:r<.57f?stud:ball;
    V side=X,top=Z,face=-Y;
    if(kind==1){side=tanx(.65f);face=radial(.65f);}
    m.items.push_back({v4(side*r),v4(top*r),v4(face*r),v4(p,kind),Q{shade,label,intensity,group}});
}
void plaque(V p,float w,float h,float d,int kind,float shade){
    tile.items.push_back({v4(X*w),v4(Z*h),v4(-Y*d),v4(p,kind),Q{shade,-1,0,group}});
}
void link(V a,V b,float r,float shade,float amount=1,float style=0,float taper=1,float accent=0){
    amount=clamp1(amount);
    if(amount<.001f||r<.002f||distance(a,b)<.001f)return;
    float frame=F.up.w/F.rt.w;
    float factor=style==2?.76f:1.f;
    r=std::max(r*(1.33f+.26f*S(21.f,63.f,frame))*factor,frame*(style==2?.000615f:style==3?.0008f:.00115f)*S(.0f,.013f,r));
    Mesh &m=r>.068f?stem:r>.018f?thread:silk;
    m.items.push_back({v4(a,r),v4(b,amount),Q{style,taper,accent,0},Q{0,0,0,-1},Q{shade,-1,0,group}});
}
void stream(V a,V b,float r,float start,float end,float shade=1,float off=.23f,float style=0){
    float progress=S(start,end,T);
    if(off>0)link(a,b,r*.62f,off,1,style);
    if(progress>.001f)link(a,b,r,shade,progress,style);
    if(progress>0&&progress<1)node(onCurve(a,b,progress),r*2.33f,1,-1,0,.84f);
}
void circlet(V p,float r,float shade,float spin=0){
    if(r<.09f)return;
    roundHalo.items.push_back({v4(tanx(spin)*r),v4(Z*r),v4(radial(spin)*r),v4(p,0),Q{shade,-1,0,group}});
}
float gate(float a,float b,float c,float d,float t){return E(a,b,t)*(1-E(c,d,t));}
float hold(float a,float b,float c,float d){return gate(a,b,c,d,T);}
void wire(V a,V b,float r,float tone,float progress=1){
    if(progress<.005f||distance(a,b)<.001f)return;
    Mesh &m=abs(a.z-b.z)>.25f?stem:thread;
    m.items.push_back({v4(a,r),v4(b,progress),Q{4,1,0,0},Q{0,0,0,-1},Q{tone,-1,0,group}});
}
V sfRoot(){return {-19.f-15.f*E(22.73f,23.46f,T),0,72};}
V sfJoint(int d){
    float turn=(1-flatten)*.65f*(sinf(d*.91f+T*.82f)-sinf(T*.82f))*.5f;
    return sfRoot()+V{-6.14f*d+2.4f*turn,5.91f*sinf(.83f*d)*(1-flatten),-6.28f*d};
}
V sfLeaf(int n){
    if(n==7)return sfJoint(7);
    V p=sfJoint(n);
    return p+V{6.04f,(-2.45f+2.f*sinf(.79f*n+T*.49f))*(1-flatten),-6.28f};
}
V focusLeaf(){return sfLeaf(3);}
void strands(V p,int index,float shrink){
    if(shrink<.003f)return;
    for(int j=0;j<32;j++){
        float u=(j%8-3.5f),v=(j/8-1.5f);
        float a=.47f*sin(T*.84f+index*.47f)+.24f;
        V vct=(tanx(a)*(.47f*u)+radial(a)*(.92f*v))*shrink;
        V top=p+vct*.52f-Z*(1.96f*shrink);
        V end=p+vct-Z*((4.4f+.34f*cosf(u*.57f))*shrink);
        link(p,top,.033f*shrink,.63f);
        link(top,end,.057f*shrink,.77f,1,3);
    }
}
// In the unbalanced lesson, address index 1 at depth 4 is leaf 3.
constexpr int starts[32]={12,15,1,6,8,4,7,2,4,0,2,2,4,10,2,13,10,8,11,12,14,10,4,9,15,10,12,13,13,1,4,2};
void chains(V p){
    if(opened<.001f)return;
    group=3;
    float run=15.f*sat(5.93f,8.02f,T);
    float step=floorf(run)+S(.04f,.92f,run-floorf(run));
    float full=S(7.94f,8.12f,T);
    float activate=S(8.70f,8.97f,T), done=E(9.19f,9.49f,T);
    float fold=E(9.89f,10.73f,T);
    float spread=E(4.83f,5.67f,T)*(1-fold);
    V hub=p-Z*(3.99f*spread);
    for(int i=0;i<32;i++){
        float u=float(i)/31, rel=15.5f-i;
        float s=hold(4.74f+.25f*u,5.59f+.21f*u,9.82f+.13f*u,10.63f+.11f*u);
        if(s<.003f)continue;
        int start=starts[i];
        float angle=.32f*(1-spread)+.068f*sinf(.26f*i+T);
        V fan=tanx(angle)*((i%8-3.5f)*.32f)+radial(angle)*((i/8-1.5f)*.49f);
        V source=p+fan*.86f-Z*2.42f;
        float tipRun=clamp1(step+start-14);
        auto location=[&](float k){
            float w=(k-7.5f)/7.5f;
            float bow=(.165f*w*w+.237f*sinf(.17f*i+T*.73f))*(1-done);
            float trace=hold(5.14f,5.68f,6.65f,7.56f);
            if(i==9)bow-=.32f*trace;
            V dest=p+V{-12.63f+.626f*k,bow,-3.99f+.279f*rel+trace*.31f*(i==9?0:i>9?-1:1)};
            return morph(source+Z*(.71f*w),dest,s);
        };
        V first=location(start), last=location(15);
        float head=std::min(15.f,start+step);
        wire(first,last,.012f*s,.21f);
        wire(first,location(head),.019f*s,.84f);
        for(int k=0;k<=15;k++){
            float phase=E(4.79f+.21f*u+.15f*(1-k/15.f),5.62f+.17f*u+.04f*(1-k/15.f),T)*(1-fold);
            if(phase<.005f)continue;
            V here=location(k);
            bool before=k<start,signature=k==start,tipCell=k==15;
            float lit=before?0.f:S(-.51f,.03f,head-k);
            float spark=before?0.f:pulse(k-head,.47f)*(1-tipRun);
            float tone=before?.07f:signature?.98f:.059f+.48f*lit+.455f*spark;
            float select=hold(5.18f,5.62f,6.74f,7.55f);
            tone=i==9?lerp(tone,lit*.84f+.16f,select):tone*(1-.65f*select);
            float size=phase*(1+.207f*spark)*(1+(i==9?.38f:-.08f)*select);
            if(tipCell){size*=1+.13f*tipRun;tone=lerp(tone,1,tipRun);}
            if(before){wire(here-X*.069f*s,here+X*.069f*s,.014f*s,.055f);continue;}
            float width=.161f*size,h=.078f*size,d=.067f*size;
            float tilt=.11f*std::sin(.42f*i+T*1.81f)*(1-full)+1.09f*(1-s);
            V side=tanx(tilt),out=radial(tilt);
            tile.items.push_back({v4(side*width),v4(Z*h),v4(out*d),v4(here,signature?8:9),Q{tone,-1,spark*.5f,group}});
        }
        if(head<14.999f&&run>0){
            V loc=location(head);
            float hero=(i==9?hold(5.24f,5.73f,6.74f,7.68f):0.f); node(loc-Y*(.093f+.057f*hero),.087f+.042f*hero,1,-1,0,.39f);
        }
        float emerge=S(5.43f,6.17f,T)*(1-fold);
        V end=hub+V{-1.171f*spread,0,rel*.0152f*spread};
        wire(last,end,.010f*s,.085f+.29f*tipRun,emerge);
        float gather=S(8.055f+.158f*u,8.683f+.158f*u,T);
        if(gather>0){
            wire(last,end,.016f*s,.803f,gather);
            if(gather<1){
                V dot=morph(last,end,S(0,1,gather));dot.x=lerp(last.x,end.x,gather);
                node(dot,.067f,.97f,-1,0,.58f);
            }
        }
    }
    if(spread>.005f){
        float h=spread*(1+.105f*pulse(T-8.88f,.18f));
        V lift=hub+Z*(.41f*spread);
        float go=S(8.85f,9.35f,T);
        link(lift,p,.025f*spread,.3f);
        link(lift,p,.057f*spread,.94f,go);
        if(go>0&&go<1)node(morph(lift,p,go),.143f,1,-1,0,.74f);
        plaque(hub,1.225f*h,.578f*h,.183f*h,5,.773f+.227f*activate);
    }
}
void stateful(){
    if(T>=23.63f)return;
    float unfold=1-E(22.73f,23.42f,T);
    size_t j0[10]; for(int j=0;j<10;j++)j0[j]=models[j]->items.size();
    float choose=hold(3.24f,4.53f,11.93f,12.83f);
    for(int d=1;d<=7;d++){
        group=1;
        V p=sfJoint(d-1),a=sfJoint(d),b=sfLeaf(d-1);
        float at=10.22f+(4-d)*.284f;
        float deep=d<4?hold(at+.19f,at+.51f,12.04f,12.83f):0.f;
        float shade=.77f-.425f*choose;
        float arrive=pulse(T-.39f-.147f*d,.19f);
        if(d==1){
            node(p,1.43f+.22f*arrive,1);
            circlet(p,2.04f+.30f*arrive,1);
        }
        link(p,a,.184f,lerp(shade,1,deep));
        if(d<4&&T>at+.17f&&T<12.79f)link(a,p,.231f,1,S(at+.246f,at+.564f,T)*(1-S(12.13f,12.85f,T)));
        if(d<7)node(a,.843f*(1+.23f*arrive),lerp(shade,.97f,deep));
        else{
            node(a,1.63f*(1+.124f*arrive),.884f,7);
            strands(a,7,1);
        }
        if(d==4)group=2;
        link(p,b,.141f,d==4?.745f:shade);
        if(d==4){
            float light=hold(10.15f,10.59f,12.10f,12.81f);
            if(light>0)link(b,p,.213f,1,light);
            float response=pulse(T-9.40f,.18f);
            float rad=lerp(1.648f,.817f,opened);
            node(b,rad*(1+.16f*response),1,3,0,.44f*response);
            if(choose>.001f){
                circlet(b,rad*(1.12f+.266f*choose+.17f*response)*S(.06f,.64f,choose),.95f);
                float flip=hold(4.10f,5.06f,5.13f,5.84f)+hold(9.16f,9.54f,9.66f,10.21f);
                if(flip>0)circlet(b,rad*(1.305f+.423f*flip),.65f,flip*.534f);
            }
            strands(b,3,1-opened);
            chains(b);
        }else{
            node(b,1.65f*(1+.153f*arrive),.896f,d-1);
            strands(b,d-1,1);
        }
    }
    if(unfold<1){
        V joint=sfRoot();
        auto fold=[&](V p){return joint+(p-joint)*unfold;};
        for(int j=0;j<10;j++)for(size_t i=j0[j];i<models[j]->items.size();i++){
            auto&o=models[j]->items[i];
            if(o.p.w<0){o.x.xyz=fold(o.x.xyz);o.x.w*=unfold;o.y.xyz=fold(o.y.xyz);}
            else{o.p.xyz=fold(o.p.xyz);o.x*=unfold;o.y*=unfold;o.z*=unfold;}
        }
    }
}
// Ten fixed-height FORS trees. The last seven levels are represented by bundles.
// A single square at the base of each crown marks the selected leaf.
float revealForest;
V SL(float u,float y,float z){
    float w=1-.19f*slim;
    z-=std::max(20.5f-z,0.f)*.61f*revealForest;
    return {stateless+u*w,y*(1-.88f*slim),capZ+(z-capZ)*(1-.432f*slim)};
}
const int picks[]={1541,5454,2937,7947,4807,7766,4034,4519,4771,781};
V fk(){return SL(0,0,20.5f);}
V crown(int i,int depth,int idx){
    float s=i-4.5f,a=.15f*s+.051f*cosf(T*.66f+s);
    float w=(idx+.5f)/float(1<<depth)-.5f;
    float x=s*6.25f;
    float z=13.1f-depth*3.88f;
    float bend=.43f*s*s;
    float detail=depth==2?.68f*(idx%2?1:-1):0;
    return SL(x+5.68f*cosf(a)*w,bend+5.68f*sinf(a)*w+detail,z+.18f*sinf(T*1.1f+s+idx)*(1-slim));
}
void fors(){
    group=4;
    float active0=1.f-S(12.70f,13.96f,T);
    float stretch=1.f-.66f*slim;
    for(int i=0;i<10;i++){
        float s=i-4.5f;
        float start=14.10f+i*.043f;
        int choice=picks[i]>>11;
        V head=crown(i,0,0);
        for(int k=0;k<4;k++){
            V p=crown(i,2,k);
            int selected=(picks[i]>>7)&15;
            for(int j=0;j<16;j++){
                float r=(j-7.5f)/15.f;
                bool pick=k==choice&&j==selected;
                if(pick)r+=(((picks[i]&127)+.5f)/128-.5f)/15.f;
                V bottom=p+V{1.16f*r*(1-.17f*slim),(float((j*7)%16)-7.5f)*.171f*stretch,-5.37f*(1-.37f*slim)*(1+.61f*revealForest)};
                if(pick){
                    float go=S(start,start+.56f,T);
                    node(bottom,.347f+.19f*pulse(T-start,.17f),1,-1,1);
                    link(bottom,p,.073f,.29f);
                    link(bottom,p,.108f,1,std::max(active0,go));
                    if(go>0&&go<1)node(onCurve(bottom,p,go),.35f,1,-1,0,.43f);
                }else{
                    link(bottom,p,.0145f*stretch,.11f+.062f*(j%3),1,2,.74f);
                }
            }
            node(p,.235f,k==choice?.28f+.68f*std::max(active0,S(start+.43f,start+.58f,T)):.26f);
        }
        for(int d=2;d>=1;d--)for(int k=0;k<(1<<d);k++){
            V p=crown(i,d,k),q=crown(i,d-1,k/2);
            bool active=k==(choice>>(2-d));
            float phase=start+.544f+(2-d)*.245f;
            link(p,q,.071f,.31f);
            if(active){
                float go=S(phase,phase+.258f,T);
                link(p,q,.125f,1,std::max(active0,go));
                if(go>0&&go<1)node(onCurve(p,q,go),.294f,1,-1,0,.43f);
            }
            if(d==1)node(p,.294f,lerp(.27f,1,active?std::max(active0,S(phase-.12f,phase,T)):0.f));
        }
        float run=S(start+.88f,start+1.053f,T);
        float arrive=pulse(T-start-1.077f,.175f)+pulse(T-1.37f-i*.041f,.19f);
        node(head,1.049f+.243f*arrive,.76f+.24f*std::max(active0,run),i,0,.2f*arrive);
        float go=15.555f+i*.021f;
        V hub=fk();
        V outlet=hub+V{s*.27f,0,-.35f}*(1-.3f*slim);
        float progress=S(go,16.32f+.012f*i,T);
        link(head,outlet,.073f,.34f);
        link(head,outlet,.114f,.997f,std::max(progress,active0));
        if(progress>.001f&&progress<.996f)node(onCurve(head,outlet,progress),.313f,1,-1,0,.47f);
    }
    float g=1+.104f*pulse(T-16.43f,.161f);
    float large=hold(15.07f,16.31f,17.28f,17.90f);
    plaque(fk(),(3.64f+4.f*large)*g,(1.08f+1.21f*large)*g,.681f*g,4,.92f);
}
float layerZ(int l){return 30.4f+10.4f*l+3.9f*hold(15.9f,16.5f,17.83f,19.76f);}
float centralWidth(int l){return 18.0f+1.54f*l;}
V xmss(int l,int side,int d,int idx){
    float a=centralWidth(l),height=side?4.5f:6.41f;
    float pitch=std::min(13.5f,(37.f-a*.5f)/std::max(1,4-l));
    float offset=side==0?0:copysignf(a*.5f+(float(abs(side))-.5f)*pitch,side);
    float width=side?pitch*.966f:a;
    float ph=(idx+.5f)/float(1<<d)-.5f;
    float rotation=.48f*sinf(.9f*l+.66f*T)* hold(15.8f,17.15f,19.8f,21.6f);
    float yy=side?float(abs(side))*2.88f+3.1f:1.43f*sinf(l*1.75f);
    float depth=d?cosf(.8f*idx+2.f*d+l)*1.36f:0;
    yy+=depth+ph*rotation*width;
    return SL(offset+width*ph,yy,layerZ(l)-height*d/(side?2.f:3.f));
}
const int levels[]={414,187,259,186,2};
// WOTS-TW bridges terminate at the exact selected x-coordinate in each group of 64.
V slEntry(int l){
    int sel=levels[l]>>6;
    V p=xmss(l,0,3,sel);
    float disp=centralWidth(l)*(((levels[l]&63)+.5f)/512.f-1.f/16.f);
    return p+V{disp*(1-.19f*slim),0,-.947f*(1-.432f*slim)};
}
void hypertree(){
    group=5;
    float guide=1-S(13.01f,14.f,T);
    for(int l=0;l<5;l++){
        float start=17.18f+.82f*l;
        int sel=levels[l]>>6;
        V prev=l?xmss(l-1,0,0,0):fk()+Z*(.94f+1.23f*hold(15.07f,16.31f,17.28f,17.90f));
        V end=slEntry(l), bucket=xmss(l,0,3,sel);
        float dash=std::max(guide,S(start,start+.205f,T));
        link(prev,end,.093f,.277f,1,1); link(prev,end,.144f,.994f,dash,1);
        if(dash>0&&dash<1&&guide==0)node(onCurve(prev,end,dash),.311f,1,-1,0,.37f);
        float pass=std::max(guide,S(start+.186f,start+.286f,T));
        node(end,.369f,.312f+.688f*dash,-1,1);
        link(end,bucket,.088f,.38f);
        link(end,bucket,.158f,.94f,pass);
        for(int j=-(4-l);j<=4-l;j++){
            int depth=j?2:3;
            float strength=j?.288f:.44f;
            float weight=j?.076f:.103f;
            if(l>0&&j!=0){
                int align=j<0?j-1:j+1;
                V a=xmss(l-1,align,0,0),b=xmss(l,j,2,j<0?0:3);
                link(a,b,.060f,.377f,1,1);
            }
            if(l>0&&j==0)for(int dir:{-1,1}){
                V a=xmss(l-1,dir,0,0);
                V b=xmss(l,0,3,(dir<0?(sel==0?1:0):(sel==7?6:7)));
                link(a,b,.06f,.31f,1,1);
            }
            for(int d=depth;d>=0;d--)for(int i=0;i<(1<<d);i++){
                V p=xmss(l,j,d,i);
                bool path=j==0&&i==(sel>>(depth-d));
                float at=start+.265f+.182f*(depth-d);
                if(d){
                    V parent=xmss(l,j,d-1,i>>1);
                    link(p,parent,weight,strength);
                    if(path){
                        float k=S(at,at+.206f,T);
                        link(p,parent,.173f,1,std::max(guide,k));
                        if(k>0&&k<1)node(onCurve(p,parent,k),.302f,1,-1,0,.54f);
                    }
                }
                float active=path?std::max(guide,S(at-.11f,at+.02f,T)):0;
                float rad=j?(d?.223f:.37f):(d==0?(l==4?1.09f:.75f):d==depth?.303f:.393f);
                float beat=pulse(T-at-.042f,.122f)+pulse(T-.35f-(4-l)*.19f,.15f);
                if(!j&&d==depth){
                    // A grouped subtree narrows into the node above it. The actual chosen index carries a square.
                    float spread=(1-.19f*slim)*centralWidth(l)/16.f;
                    float down=.947f*(1-.432f*slim);
                    for(int h=-3;h<=3;h++){
                        V low=p+V{spread*.935f*(h/3.f),0,-down};
                        link(low,p,.023f,.21f,1,2);
                    }
                }
                node(p,rad*(1+.267f*active+.33f*active*beat),lerp(strength,1,active),-1,d==depth&&j?1:0,.32f*active*beat);
                if(d==0&&l==4&&j==0)circlet(p,1.92f+.27f*beat,.94f);
            }
        }
    }
}
void bridge(){
    group=6;
    V top=publicKey-Z*4.57f;
    V right=xmss(4,0,0,0),left=sfRoot();
    float over=hold(11.64f,12.06f,12.46f,13.14f);
    link(right,top,.203f,.943f-.54f*over);
    link(left,top,.203f,.943f);
    for(V dst:{right,left}){
        float advance=S(-.16f,.49f,T);
        if(advance>0&&advance<1)node(onCurve(top,dst,advance),.618f,1,-1,0,.375f);
    }
    float size=1+.021f*pulse(T-11.92f)+.027f*pulse(T-21.83f);
    plaque(publicKey,17.4f*size,5.02f*size,1.03f,3,.979f);
}

// One camera and an uninterrupted world-space move from the key to the homepage.
void scene(float t){
    T=t;
    opened=hold(4.77f,5.69f,9.89f,10.84f);
    flatten=1-hold(2.25f,3.76f,10.10f,11.94f);
    slim=1-hold(12.91f,14.25f,21.09f,22.17f);
    showHome=E(22.89f,23.53f,t);
    revealForest=hold(13.02f,14.21f,16.36f,17.17f);
    V anchor=focusLeaf();
    float cx=spline(t,{{0,-1.5},{2.20,-.59},{3.56,-37.62},{4.12,-37.81},{4.99,-31.38},{5.63,-31.38},{9.94,-31.38},{10.87,-37.10},{11.93,-1.19},{12.92,-.14},{14.27,33.95},{15.65,34.3},{16.95,34},{17.68,36.92},{18.57,33.8},{19.76,34.76},{21.17,34},{22.04,-.17},{22.83,-.61},{23.96,-65.21},{26,-65.21}});
    float cz=spline(t,{{0,40.31},{2.15,41.32},{3.54,37.65},{4.14,37.72},{4.96,45.12},{10,45.12},{10.92,39.7},{11.97,52.58},{12.94,52.57},{14.24,-.83},{15.46,-3.94},{16.16,-.2},{17.03,19.11},{17.69,28.71},{18.45,38.4},{19.24,46.56},{20.43,38.88},{21.24,38.62},{22.13,42.59},{22.85,42.59},{23.93,62.02},{26,61.89}});
    float cy=spline(t,{{0,0},{2.3,0},{3.64,-.85},{4.88,0},{12.8,0},{14.20,3.25},{15.69,1.95},{16.88,0},{18.82,-.5},{21.09,0},{26,0}});
    float relx=spline(t,{{4.79,0},{4.98,-1.18},{5.83,-11.66},{6.44,-10.18},{7.69,-5.77},{8.35,-5.73},{9.42,-1.54},{10.04,-.75},{10.68,0}});
    float relz=spline(t,{{4.77,-1.72},{5.07,-1.55},{5.81,-2.87},{6.38,-2.95},{7.72,-5.53},{8.34,-5.58},{9.49,-2.93},{10,-2.98},{10.82,-2.56}});
    float phi=spline(t,{{0,-.146},{1.66,.073},{2.45,.042},{3.72,-.219},{4.84,.25},{5.75,-.513},{6.54,.19},{7.58,.084},{8.34,-.057},{9.6,.226},{10.95,-.321},{12.06,.029},{12.95,.05},{14.04,.72},{15.41,-.28},{16.23,.034},{17.62,.437},{18.89,-.53},{20.16,.289},{21.4,.065},{22.33,-.036},{22.86,.021},{24.08,.017},{26,0}});
    float el=spline(t,{{0,-.09},{1.81,.073},{2.53,.035},{3.35,.196},{4.95,-.117},{5.84,.117},{6.75,-.064},{7.8,.021},{8.36,.01},{9.61,-.09},{10.93,.069},{12.38,.027},{13.99,.295},{15.72,-.05},{16.63,.185},{17.86,-.27},{19.68,.203},{21.16,.052},{22.37,.023},{23.74,.071},{26,0}});
    float roll=spline(t,{{0,-.028},{1.85,0},{2.76,.051},{3.63,.013},{4.96,-.106},{5.66,.148},{6.56,-.077},{7.78,.013},{8.38,0},{9.79,-.081},{10.84,.061},{11.91,0},{12.91,0},{13.91,.131},{15.26,-.037},{16.45,.032},{17.68,-.15},{18.87,.172},{20.39,-.084},{21.39,.01},{22.67,0},{23.39,.046},{24.26,-.008},{26,0}});
    float width=spline(t,{{0,144.7},{1.87,140.5},{2.36,139.4},{3.53,86.12},{4.06,84.30},{4.94,12.97},{5.77,5.02},{6.29,5.82},{7.75,16.46},{8.27,16.43},{9.48,10.78},{9.98,10.63},{10.91,80.8},{11.93,141.47},{12.85,139.46},{14.08,56.82},{15.21,72.74},{15.86,72.90},{17.02,22.47},{17.68,20.63},{18.72,26.94},{19.37,39.38},{20.41,89.45},{21.35,90.71},{22.13,142.98},{22.82,142.88},{23.94,358.29},{26.31,338.82}});
    float k=spline(t,{{0,1.51},{2.57,1.58},{3.94,1.49},{4.8,1.20},{5.73,1.36},{7.26,1.94},{8.36,2.04},{9.8,1.38},{11.43,1.49},{13.05,1.6},{14.12,.94},{15.43,1.61},{17.56,1.035},{19.28,1.19},{21.14,1.72},{23.62,1.55}});
    float iris=spline(t,{{0,.013},{3.52,.014},{4.84,.04},{5.78,.025},{6.32,.029},{7.43,.009},{8.37,.007},{9.64,.031},{11.32,.016},{13.06,.014},{14.17,.037},{15.53,.013},{17.71,.032},{18.83,.027},{21.03,.011},{22.84,.014},{24.3,.007}});
    V target=morph(V{cx,cy,cz},anchor+V{relx,-.27f*pulse(t-5.95f,.69f),relz},hold(4.05,4.99,10.02,10.98));
    camera(t,target,phi,el,roll,width,k,iris,target,width*1.77f,V{-1,-1.3f,1.6f});
    F.paper=Q{flatten,slim,showHome,opened};F.logo=v4(sfJoint(3));
    if(t<23.92){
        if(t<4.75f||t>10.42f){fors();hypertree();bridge();}
        if(t<14.06f||t>21.01f)stateful();
    }
    V center=publicKey+X*((600.f-850.875f)*.26f)+Z*((145.f-400)*.26f);
    center.y=lerp(12,1.26f,showHome);
    if(t>22.04)flat.items.push_back({v4(X*(730*.26f)),v4(Z*(515*.26f)),v4(-Y),v4(center,6),{}});
}
