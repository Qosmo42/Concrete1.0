#pragma once
// The two roots sit independently under the public key. Z is height. X and Y span the forest.
float T,flatten,showHome,slim;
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
    if(r<.185f)r*=1.26f;
    Mesh& m=kind==1?tip:kind==2?tile:r<.16f?bead:r<.57f?stud:ball;
    V side=X,top=Z,face=-Y;
    if(kind==1){side=tanx(.65f);face=radial(.65f);}
    m.items.push_back({v4(side*r),v4(top*r),v4(face*r),v4(p,kind),Q{shade,label,intensity,0}});
}
void plaque(V p,float w,float h,float d,int kind,float shade){
    tile.items.push_back({v4(X*w),v4(Z*h),v4(-Y*d),v4(p,kind),Q{shade,-1,0,0}});
}
void link(V a,V b,float r,float shade,float amount=1,float style=0,float taper=1,float accent=0){
    amount=clamp1(amount);
    if(amount<.001f||r<.002f||distance(a,b)<.001f)return;
    float frame=F.up.w/F.rt.w;
    float factor=style==2?.76f:1.f;
    r=std::max(r*(1.33f+.26f*S(21.f,63.f,frame))*factor,frame*(style==2?.000615f:style==3?.0008f:.00115f)*S(.0f,.013f,r));
    Mesh &m=r>.068f?stem:r>.018f?thread:silk;
    m.items.push_back({v4(a,r),v4(b,amount),Q{style,taper,accent,0},Q{0,0,0,-1},Q{shade,-1,0,0}});
}
void stream(V a,V b,float r,float start,float end,float shade=1,float off=.23f,float style=0){
    float progress=S(start,end,T);
    if(off>0)link(a,b,r*.62f,off,1,style);
    if(progress>.001f)link(a,b,r,shade,progress,style);
    if(progress>0&&progress<1)node(onCurve(a,b,progress),r*2.33f,1,-1,0,.84f);
}
void circlet(V p,float r,float shade,float spin=0){
    if(r<.09f)return;
    roundHalo.items.push_back({v4(tanx(spin)*r),v4(Z*r),v4(radial(spin)*r),v4(p,0),Q{shade,-1,0,0}});
}
V SL(float u,float y,float z){
    float w=1-.19f*slim;
    z-=std::max(20.5f-z,0.f)*.54f*(1-S(3.46f,4.37f,T));
    return {stateless+u*w,y*(1-.88f*slim),capZ+(z-capZ)*(1-.432f*slim)};
}
const int picks[]={1541,5454,2937,7947,4807,7766,4034,4519,4771,781};
V fk(){return SL(0,0,20.5f);}
V crown(int i,int depth,int idx){
    float s=i-4.5f,a=.115f*s+.035f*cosf(T*.66f+s);
    float w=(idx+.5f)/float(1<<depth)-.5f;
    float x=s*6.25f;
    float z=13.1f-depth*3.88f;
    float bend=.43f*s*s;
    float g=S(0,3.3f,T);
    float detail=depth==2?.68f*(idx%2?1:-1):0;
    return SL(x+5.68f*cosf(a)*w,bend+5.68f*sinf(a)*w+detail,z+.18f*sinf(T*1.1f+s+idx)*(1-slim));
}
void fors(){
    const int N=10;
    float opened=1.f-.72f*slim;
    for(int i=0;i<N;i++){
        float s=i-4.5f;
        float first= -.61f+i*.066f;
        int choice=picks[i]>>11;
        V head=crown(i,0,0);
        float time=2.37f+.075f*abs(i-4);
        for(int k=0;k<4;k++){
            V p=crown(i,2,k);
            float w=1.22f;
            int selected=(picks[i]>>7)&15;
            // Each of the app's four grouped triangles opens into a fan of fine, spatial strands.
            for(int j=0;j<16;j++){
                float r=(j-7.5f)/15.f;
                V q=p+V{w*r,(float((j*7)%16)-7.5f)*.216f,-5.29f}*V{1-.17f*slim,opened,(1-.38f*slim)*(1+.54f*(1-S(3.46f,4.37f,T)))};
                bool pick=k==choice&&j==selected;
                float fade=1-S(3.40f,4.22f,T);
                if(pick){
                    node(q,.157f,1,-1,1);
                    stream(q,p,.069f,first,first+1.1f,1,.43f);
                }else{
                    link(q,p,.014f*opened,.19f+.11f*(j%3),1,2,.74f);
                    if(fade>.05f)node(q,.043f*fade,.33f,-1,1);
                }
            }
            node(p,.181f,k==choice&&T>first+1?.94f:.28f);
        }
        for(int d=2;d>=1;d--)for(int k=0;k<(1<<d);k++){
            V p=crown(i,d,k),q=crown(i,d-1,k/2);
            bool active=k==(choice>>(2-d));
            float phase=first+1.04f+(2-d)*.49f;
            if(active)stream(p,q,.083f,phase,phase+.56f,1,.44f);
            else link(p,q,.041f,.34f);
            if(d==1)node(p,.255f,lerp(.27f,1,active?S(phase-.24f,phase,T):0));
        }
        float run=S(first+1.83f,first+2.14f,T);
        node(head,1.013f+.137f*pulse(T-first-2.08f),.81f+.19f*run,i,0,.16f);
        float go=1.48f+i*.042f;
        V hub=fk();
        V outlet=hub+V{s*.23f,0,-.35f}*(1-.3f*slim);
        float progress=S(go,2.97f+.023f*i,T);
        link(head,outlet,.090f,.91f,progress);
        if(progress>.001f&&progress<.996f)node(onCurve(head,outlet,progress),.157f,1);
    }
    float g=S(2.78f,3.11f,T);
    if(g>.01f)plaque(fk(),3.09f*g,1.01f*g,.80f*g,4,1);
}
float layerZ(int l){return 30.4f+10.4f*l;}
float centralWidth(int l){return 18.0f+1.54f*l;}
V xmss(int l,int side,int d,int idx){
    float a=centralWidth(l),height=side?4.5f:6.41f;
    float pitch=std::min(13.5f,(37.f-a*.5f)/std::max(1,4-l));
    float offset=side==0?0:copysignf(a*.5f+(float(abs(side))-.5f)*pitch,side);
    float width=side?pitch*.966f:a;
    float ph=(idx+.5f)/float(1<<d)-.5f;
    float rotation=.48f*sinf(.9f*l+.66f*T)* (1-S(6.9f,9.2f,T));
    float yy=side?float(abs(side))*2.88f+3.1f:1.43f*sinf(l*1.75f);
    float depth=d?cosf(.8f*idx+2.f*d+l)*1.36f:0;
    yy+=depth+ph*rotation*width;
    return SL(offset+width*ph,yy,layerZ(l)-height*d/(side?2.f:3.f));
}
const int levels[]={414,187,259,186,2};
void hypertree(){
    if(T<3.5f)return;
    for(int l=0;l<5;l++){
        float start=4.04f+.837f*l;
        float appear=S(start-.47f,start+.38f,T);
        if(appear<.002f)continue;
        int sel=levels[l]>>6;
        float arrival=start+.81f;
        V prev=l?xmss(l-1,0,0,0):fk();
        V end=xmss(l,0,3,sel);
        // Dashes distinguish WOTS-TW bridges from the Merkle edges.
        stream(prev,end,.114f,start-.02f,start+.29f,1,-1,1);
        V root=xmss(l,0,0,0);
        for(int j=-(4-l);j<=4-l;j++){
            int depth=j?2:3;
            float strength=j?.367f:.51f;
            float grow=S(start-.43f+.083f*abs(j),start+.31f+.083f*abs(j),T);
            if(grow<.005f)continue;
            float weight=j?.067f:.101f;
            if(l>0&&j!=0){
                int align=j<0?j-1:j+1;
                V a=xmss(l-1,align,0,0),b=xmss(l,j,2,j<0?0:3);
                link(a,b,.050f,.40f,grow,1);
            }
            if(l>0&&j==0)for(int dir:{-1,1}){
                V a=xmss(l-1,dir,0,0);
                V b=xmss(l,0,3,(dir<0?(sel==0?1:0):(sel==7?6:7)));
                link(a,b,.052f,.33f,grow,1);
            }
            for(int d=depth;d>=0;d--){
                for(int i=0;i<(1<<d);i++){
                    V p=xmss(l,j,d,i);
                    bool path=j==0&&i==(sel>>(depth-d));
                    float at=start+.265f+.182f*(depth-d);
                    if(d){
                        V parent=xmss(l,j,d-1,i>>1);
                        link(p,parent,weight*grow,strength,grow);
                        if(path)stream(p,parent,.151f,at,at+.21f,1,-1);
                    }
                    float active=path?S(at-.11f,at+.02f,T):0;
                    float rad=j?(d?.231f:.387f):(d==0?(l==4?1.04f:.72f):d==depth?.324f:.37f);
                    node(p,rad*(1+.28f*active+.24f*active*pulse(T-at-.058f))*grow,lerp(strength,1,active),-1,d==depth?1:0);
                    if(d==0&&l==4&&j==0)circlet(p,1.78f*grow,.84f);
                }
            }
        }
    }
}
V sfRoot(){return {-19.f-15.f*E(16.29f,17.02f,T),0,72};}
V sfJoint(int d){
    float turn=(1-flatten)*.48f*sinf(d*.99f+T*.45f);
    return sfRoot()+V{-6.14f*d+4.46f*turn,7.42f*sinf(.83f*d)*(1-flatten),-6.28f*d};
}
V sfLeaf(int n){
    if(n==7)return sfJoint(7);
    V p=sfJoint(n);
    return p+V{6.04f, -2.86f+3.42f*sinf(.79f*n+T*.52f),-6.28f};
}
void sideChains(V p,int index,float amount){
    if(amount<.002f)return;
    float stretch=clamp1(amount*2);
    for(int j=0;j<32;j++){
        float u=(j%8-3.5f),v=(j/8-1.5f);
        float a=.47f*sin(T*.84f+index*.47f)+.24f;
        V vct=tanx(a)*( .47f*u)+radial(a)*(.92f*v);
        V top=p+vct*.35f-Z*1.76f;
        V end=p+vct-Z*(4.4f+.34f*cosf(u*.57f));
        link(p,top,.028f,.689f,stretch);
        if(amount>.5f)link(top,end,.058f,.83f,S(.5f,1.f,amount),3);
    }
}
void stateful(){
    if(T<10.02f)return;
    for(int d=1;d<=7;d++){
        float at=10.44f+.355f*(d-1);
        float g=S(at-.12f,at+.20f,T);
        if(g<=.001f)continue;
        V p=sfJoint(d-1),a=sfJoint(d),b=sfLeaf(d-1);
        stream(p,a,.184f,at-.08f,at+.29f,1,-1);
        link(p,b,.13f,.6f,g);
        float grow=S(at+.10f,at+.31f,T);
        if(d==1){
            node(p,1.36f,1);
            circlet(p,1.84f,.83f);
        }
        if(d<7)node(a,.898f*grow,.99f);
        else{
            node(a,1.71f*grow,1,7);
            circlet(a,1.96f*grow,.74f);
            sideChains(a,7,S(at+.12f,at+.62f,T));
        }
        node(b,1.65f*grow,.94f,d-1);
        sideChains(b,d-1,S(at+.095f,at+.60f,T));
    }
}
void bridge(){
    float amount=S(8.44f,9.65f,T);
    if(amount<=0)return;
    V top=publicKey-Z*4.13f;
    V right=xmss(4,0,0,0),left=sfRoot();
    link(right,top,.187f,.93f,amount);
    float g=S(9.23f,9.60f,T);
    if(g>.01f)plaque(publicKey,19.74f*g,4.21f*g,1.03f*g,3,.96f);
    float s=S(9.59f,10.46f,T);
    link(top,left,.18f,.97f,s);
    if(s>0&&s<1)node(onCurve(top,left,s),.54f,.94f);
}
void scene(float t){
    T=t;flatten=E(14.2,16.90,t);slim=E(13.80,15.17,t);showHome=E(16.37,17.36,t);
    float cx=spline(t,{{-.27f,5.37f},{0,5.79f},{.31f,6.89f},{1.22f,21.77f},{2.62f,34},{4.12f,34},{5.28f,35.37f},{6.88f,33.f},{8.68f,34},{9.05f,33.5f},{9.86f,.6f},{10.68f,-17.6f},{11.50f,-27.f},{12.32f,-39.93f},{13.22f,-38.8f},{14.15f,-38.42f},{15.25f,-.7f},{16.37f,.5f},{17.55f,-65.21f},{20,-65.21f}});
    float cz=spline(t,{{0,7.75},{.41,7.03},{1.14,4.51},{1.86,2.79},{2.95,-1.64},{3.55,-.56},{4.22,19.07},{4.95,28.20},{6.55,44.52},{7.33,46.25},{8.21,38.26},{8.93,38.12},{9.92,87.7},{10.78,65.95},{11.52,53.2},{12.44,35.5},{13.25,37.64},{14.03,37.73},{15.24,42.12},{16.4,42.45},{17.55,62.02},{20,61.89}});
    float cy=spline(t,{{0,7.23},{.41,6.33},{1.52,1.08},{3.05,1.95},{4.2,0},{5.0,0},{6.54,-1.1},{8.95,0},{10.4,0},{11.73,4.1},{12.4,-3.22},{13.7,0},{20,0}});
    float phi=spline(t,{{-.33f,-1.81},{0,-1.49},{1.12,-.87},{2.52,.263},{3.46,.07},{4.73,.614},{6.20,-.605},{7.55,.373},{8.77,.051},{9.86,-.19},{11.38,-.695},{12.86,.33},{13.96,.055},{15.28,-.052},{16.35,.045},{17.6,.017},{20,0}});
    float el=spline(t,{{0,.09},{.98,.389},{1.93,-.164},{2.87,.14},{3.71,.21},{4.34,-.18},{5.25,-.28},{6.61,.25},{7.9,.02},{8.66,.064},{10.04,.29},{11.26,.265},{12.62,-.118},{13.95,.08},{15.32,.024},{16.5,.061},{17.24,.067},{20,0}});
    float roll=spline(t,{{0,-.138},{1.125,.166},{2.58,.01},{3.66,0},{4.78,-.203},{6.38,.209},{7.52,-.123},{8.77,0},{9.89,-.097},{10.69,.134},{12.25,-.139},{14,0},{15.83,0},{16.86,.052},{17.74,-.009},{20,0}});
    float width=spline(t,{{-.23,5.87},{0,7.82},{.43,10.01},{1.14,20.44},{1.85,39.26},{2.73,68.82},{3.32,69.29},{4.25,12.75},{5.03,17.56},{6.33,27.24},{7.2,39.6},{8.18,88.4},{8.81,90.4},{9.82,51.6},{10.57,25.45},{11.61,28.75},{12.32,34.31},{13.35,82.86},{14.05,83.25},{15.12,138.3},{16.44,131.55},{17.63,359.27},{20.42,338.8}});
    float k=spline(t,{{0,1.37},{1.55,.97},{3.15,1.36},{4.96,1.03},{6.46,1.08},{8.77,1.62},{9.62,1.38},{11.7,1.09},{13.74,1.75},{15.45,1.49},{17.8,1.52}});
    float iris=spline(t,{{0,.033},{1.2,.039},{2.82,.013},{4.25,.038},{5.46,.035},{6.54,.041},{8.32,.015},{9.97,.022},{12.3,.031},{13.51,.02},{16.68,.019},{19.,.007}});
    V target={cx,cy,cz};
    camera(t,target,phi,el,roll,width,k,iris,target,width*1.7f,V{-1,-1.3f,1.6f});
    F.up.w-=.808f*(1-S(.14f,.78f,t));F.paper=Q{flatten,slim,showHome,0};F.logo=v4(publicKey);
    if(t<17.42){
        if(t<9.76f||t>12.69f)fors();
        hypertree();bridge();
        size_t starts[10]={};
        for(int j=0;j<10;j++)starts[j]=models[j]->items.size();
        if(t<16.99f)stateful();
        if(t>16.20f){
            V joint=sfRoot();
            float k=1-.995f*E(16.20f,16.97f,t);
            auto fold=[&](V p){return joint+(p-joint)*k;};
            for(int j=0;j<10;j++)for(size_t i=starts[j];i<models[j]->items.size();i++){
                auto&o=models[j]->items[i];
                if(o.p.w<0){
                    o.x.xyz=fold(o.x.xyz);o.x.w*=k;o.y.xyz=fold(o.y.xyz);
                }else{o.p.xyz=fold(o.p.xyz);o.x*=k;o.y*=k;o.z*=k;}
            }
        }
    }
    V center=publicKey+X*((600.f-850.875f)*.26f)+Z*((145.f-400)*.26f);
    center.y=lerp(12,1.26f,showHome);
    if(t>15.52)flat.items.push_back({v4(X*(730*.26f)),v4(Z*(515*.26f)),v4(-Y),v4(center,6),{}});
}
