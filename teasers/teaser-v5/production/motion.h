#pragma once
// x to the right, y into the frame, z up. All geometry shares one continuous camera.
float T,visibility,focusSpan;
float ratio=4.f/3.f;
V P(float x,float y,float lift=0){return V{x,-lift,-y};}
const char *stamp0=nullptr,*stamp1=nullptr;
const char *texture0="home",*texture1="home";
float cinema(){return sat(1.33333f,1.77777f,ratio);}
float D(float feed,float wide){return lerp(feed,wide,cinema());}
constexpr int chosenLeaf=3;
float A(float l,float r){return E(l,r,T);}
float B(float l,float r){return S(l,r,T);}
float hold(float a,float b,float c,float d){return A(a,b)*(1.f-A(c,d));}
float flash(float at,float dur=.17f){float x=(T-at)/dur;return expf(-x*x);}
float sq(float x){return x*x;}
V mixp(V a,V b,float u){return a+(b-a)*u;}
V rol(V a,float u){return V{cosf(u)*a.x-sinf(u)*a.z,a.y,sinf(u)*a.x+cosf(u)*a.z};}
V pitch(V a,float u){return V{a.x,cosf(u)*a.y-sinf(u)*a.z,sinf(u)*a.y+cosf(u)*a.z};}
V yaw(V a,float u){return V{cosf(u)*a.x-sinf(u)*a.y,sinf(u)*a.x+cosf(u)*a.y,a.z};}
V dir(V a){return length(a)>.00001f?normalize(a):Z;}
float track(std::initializer_list<std::pair<float,float>> a){return spline(T,a);}
struct Path{
    V a,b,c,d;
    V at(float f)const{
        float t=clamp1(f),u=1.f-t;
        return a*(u*u*u)+b*(3.f*t*u*u)+c*(3.f*t*t*u)+d*(t*t*t);
    }
    Path flip()const{return {d,c,b,a};}
};
Path curve(V a,V d,float ease=.44f){return {a,a+Z*(d.z-a.z)*ease,d-Z*(d.z-a.z)*ease,d};}
Path straight(V a,V d){return {a,mixp(a,d,.33333f),mixp(a,d,.66667f),d};}
Path arc(V a,V d,V v,float bend=.40f){return {a,mixp(a,d,.31f)+v*bend,mixp(a,d,.69f)+v*bend,d};}
// Spatial function rendered as a tubular cubic with a fixed full-length parameter.
void cord(Path p,float r,float shade,float progress=1.f,int style=1,float glow=0){
    if(visibility<.0005f||r<.00004f||progress<.001f||distance(p.a,p.d)<.0001f)return;
    Mesh& m=style==2||r>1.05f?stem:r>.188f?thread:silk;
    m.items.push_back({v4(p.a,r),v4(p.d,clamp1(progress)),v4(p.b,0),v4(p.c,-float(style)),Q{shade,-1,glow,visibility}});
}
void shape(Mesh&m,V p,V x,V y,V z,int mode,float shade,float detail=-1,float glow=0){
    if(visibility<.0005f||length_squared(x)<.00000001f||length_squared(y)<.00000001f||length_squared(z)<.00000001f)return;
    m.items.push_back({v4(x),v4(y),v4(z),v4(p,float(mode)),Q{shade,detail,glow,visibility}});
}
void gem(V p,float r,float tone=1.f,float glow=0){
    if(r<.0002f)return;
    Mesh&m=r>focusSpan*.023f?ball:r>focusSpan*.0028f?stud:bead;
    shape(m,p,X*r,Z*r,-Y*r,0,tone,-1,glow);
}
void tipAt(V p,float r,float shade,float turn=.44f,float glow=0){
    if(r<.001f)return;
    shape(tip,p,tanx(turn)*r,Z*r,radial(turn)*r,1,shade,-1,glow);
}
void circle(V p,V side,V up,float r,float tone=.75f,bool fine=false,float glow=0){
    if(r<.001f)return;
    shape(fine?wireArc:roundHalo,p,side*r,up*r,dir(cross(side,up))*r,10,tone,-1,glow);
}
void tag(V p,float w,float h,float d,int type,float tone,float amount=1.f,V side=X,V up=Z){
    shape(tile,p,side*w,up*h,dir(cross(side,up))*d,type,tone,amount);
}
void medallion(V p,float r,float d,float shade,V side,V up,float mark=0,float shine=0,int kind=7){
    shape(coin,p,side*r,up*r,dir(cross(side,up))*d,kind,shade,mark,shine);
}
void groupCone(V p,V low,V across,float half,float shade,float glow=0){
    V up=(p-low)*.50f;
    V normal=dir(cross(up,across));
    shape(finial,(p+low)*.5f,dir(cross(normal,up))*half,normal*half*.73f,up,11,shade,0,glow);
}
void stroke(Path p,float thickness,float amount,int style=1,float radiance=1.f,float base=.23f,float swell=1.f){
    if(base>=0)cord(p,thickness*.71f,base,1,style);
    if(amount<=0)return;
    cord(p,thickness,radiance,amount,style);
    if(amount<1){
        float q=S(.0f,.13f,amount)*(1-S(.90f,1.f,amount));
        gem(p.at(amount),thickness*(1.10f+q*1.13f)*swell,1,.42f);
    }
}

// Screen-space world units are the actual CSS coordinates of the app.
// The keyboard extends toward the camera on a hinged plane.
void hardware(){
    visibility=1;
    V center=P(640,423,-12.55f);
    shape(shell,center,X*661.5f,Z*445.5f,-Y*10.36f,21,.78f);
    shape(faceplate,P(640,423,-1.26f),X*657.85f,Z*442.1f,-Y*1.26f,22,.80f);
    shape(flat,P(640,416,.16f),X*640,Z*416,-Y,6,1);
    // Inset camera lens and indicator in the black rim.
    shape(coin,P(640,-9.24,.25),X*5.15f,Z*5.15f,-Y*.21f,23,.23f);
    shape(coin,P(654,-9.24,.26),X*1.02f,Z*1.02f,-Y*.22f,22,.55f);
    shape(hinge,P(640,868,9),Y*16.f,Z*16.f,X*585.f,22,.61f);
    for(float side:{-1,1}){
        shape(hinge,P(640+side*585,868,9),Y*16.f,Z*16.f,X*11.f,21,.77f);
    }
    V front={0,-cosf(.205f),-sinf(.205f)},up=cross(front,X);
    auto deck=[&](float x,float offset,float height){return P(x,867,0)+front*offset+up*height;};
    shape(decker,deck(640,442,-20),X*662.f,-front*460.f,up*22.f,24,.85f);
    shape(touch,deck(640,269,2.4f),X*583.f,-front*207.f,up*1.65f,25,.6f);
    shape(touch,deck(640,686,2.04f),X*252.4f,-front*180.4f,up*.43f,22,.6f);
    shape(touch,deck(640,686,2.28f),X*250.95f,-front*178.98f,up*.58f,24,.75f);
    // Direction keys, modifiers and alphanumeric rows are separate metal-backed pieces.
    int k=0;
    auto slot=[&](float x,float y,float w,float h){
        shape(kcap,deck(x,y,9.1f),X*(w*.5f-3.7f),-front*(h*.5f-3.3f),up*5.85f,26,.067f,float(k++),w/75.f);
    };
    auto row=[&](float y,float height,std::initializer_list<float> sizes){
        float sum=0;for(float u:sizes)sum+=u;
        float x=65.5f;
        for(float u:sizes){float w=u*1149.f/sum;slot(x+w*.5f,y,w,height);x+=w;}
    };
    row(94,48,{1.35,1,1,1,1,1,1,1,1,1,1,1,1,1.07});
    row(153,70,{1,1,1,1,1,1,1,1,1,1,1,1,1,1.61});
    row(224,70,{1.38,1,1,1,1,1,1,1,1,1,1,1,1,1.23});
    row(295,70,{1.68,1,1,1,1,1,1,1,1,1,1,1,1.93});
    row(366,70,{2.16,1,1,1,1,1,1,1,1,1,1,2.45});
    row(437,70,{1,1,1,1.25,5.1,1.25,1,.76,.76,.76,.76});
    // Large double-radius studio background with a soft contact shadow.
    shape(flat,P(640,1010,-2800),X*12500.f,Z*11320.f,-Y,20,1);
    shape(flat,deck(640,190,-43),X*10800.f,-front*9700.f,up,27,1);
}
void surface(float t){
    texture0="home";texture1=texture0;
    F.paper=Q{0,0,0,0};
    F.accent=Q{0,0,0,0};
    F.pointer=Q{0,0,0,0};
    F.signals=Q{0,0,0,0};
    F.logo=Q{0,0,0,0};
    auto page=[&](float a,float b,const char* name,float kind=0){
        if(t<a)return;
        if(t<b){texture0=texture1;texture1=name;F.paper.x=sat(a,b,t);F.paper.y=kind;}
        else {texture0=texture1=name;F.paper.x=0;F.paper.y=0;}
    };
    page(1.87f,2.04f,"homehover");
    page(2.37f,2.79f,"stateless",1);
    page(4.17f,4.78f,"forest");
    page(5.94f,6.24f,"forest5",1);
    // The modal is drawn in front of the original forest.
    page(7.97f,8.32f,"hyper",2);
    page(8.58f,9.0f,"isolated");
    page(10.29f,10.98f,"layer4",1);
    // The live menu is drawn on a separate surface.
    page(13.47f,13.88f,"balanced",2);
    page(14.35f,14.69f,"leaf",1);
    page(15.14f,15.36f,"focus");
    page(16.07f,16.66f,"grid");
    const char* steps[]={"step4","step5","step6","step7","step8","step9","step10","step11","step12","step13","step14","step15","step16","step17","tips"};
    for(int i=0;i<15;i++)page(19.945f+i*.153f,20.086f+i*.153f,steps[i]);
    page(23.62f,24.57f,"key",1);
    page(24.93f,25.38f,"plain",2);
    page(26.97f,27.28f,"home",2);

    // Coordinates from the live controls. The pointer's tip stays on the same
    // CSS pixel regardless of delivery aspect ratio or camera position.
    auto point=[&](float a,float end,float tap,float x,float y,float dx,float dy,float size){
        if(T<a||T>=end)return;
        float s=B(a,tap),sizeAtTap=1-.158f*flash(tap+.034f,.086f);
        float transit=1-E(a+.035f,tap-.081f,T);
        float fade=hold(a,a+.17f,end-.21f,end);
        F.pointer=Q{x+dx*transit,y+dy*transit+19*sinf(s*PI),size*sizeAtTap,fade};
        F.signals.x=t-tap;F.signals.y=size;
    };
    point(1.28f,2.89f,2.36f,1037,449,-165,29,20);
    point(5.54f,6.28f,5.925f,696,665,-123,37,26);
    point(6.31f,6.87f,6.64f,661,284,44,107,23);
    point(7.32f,8.17f,7.94f,482,532,172,-68,19);
    point(8.31f,8.91f,8.58f,1082,188,-77,-48,23);
    point(11.85f,13.745f,12.23f,870,39,-128,81,21);
    if(t>12.23f&&t<13.745f){
        float a=A(12.305f,13.18f);
        F.pointer.x=870.f-50.f*a;
        F.pointer.y=39.f+140.f*a;
        if(t>13.18f){F.signals.x=t-13.48f;F.pointer.z=21*(1-.181f*flash(13.53f,.075f));}
    }
    point(13.84f,14.79f,14.32f,302,203,108,68,23);
    point(14.82f,15.78f,15.51f,746,428,-157,49,26);
    point(22.34f,23.99f,23.54f,1101,581,-127,37,21);
    point(26.41f,27.29f,26.96f,192,42,199,91,22);
}

void raisedUI(){
    stamp0=stamp1=nullptr;
    bool modal=T>6.615f&&T<8.23f, menu=T>12.216f&&T<13.91f;
    if(!modal&&!menu)return;
    // These are crops of the real native modal and navigation. Their screen
    // shadows stay anchored when the camera moves across the glass.
    float on=modal?hold(6.628f,6.95f,7.945f,8.21f):hold(12.218f,12.538f,13.48f,13.86f);
    if(on<.0002f)return;
    stamp0=modal?"ten":"menu";
    stamp1=modal?"ten":"menufx";
    float width=modal?514:296,height=modal?402.0469f:320.98f;
    float x=modal?640:787.09f,y=modal?379.0234f:237.49f;
    float after=modal?B(7.94f,8.21f):B(13.48f,13.86f);
    float scale=lerp(modal?.27f:.82f,1.f,on);
    float move=modal?B(6.68f,7.46f):B(12.36f,13.23f);
    float shift=modal?110.f:87.f;
    float z=(shift*(.685f+.315f*move))*on+4.3f;
    V c=P(x+(modal?44.f:-21.f)*after,y-(1-on)*(modal?89.f:32.f),z);
    float angle=(modal?-.115f+.26f*move:.242f-.287f*move)*on;
    V side=tanx(angle),up=pitch(Z,(modal?.069f-.145f*move:-.146f+.136f*move)*on);
    V normal=normalize(cross(side,up));up=normalize(cross(normal,side));
    visibility=B(.0,.52f)*S(.02f,.76f,on);
    F.signals.z=on;F.signals.w=modal?1:2;
    F.accent=Q{c.x,-c.z,B(12.83f,13.02f),0};
    F.logo=Q{x,y,width,height};
    V dx=side*(width*scale*.5f),dy=up*(height*scale*.5f);
    shape(faceplate,c-normal*2.26f,dx,dy,normal*2.13f,21,.73f);
    shape(flat,c,dx,dy,normal,30,1.f);
    visibility=1;
}

// One hinge for each FORS tree. At either end of the move all ten hinges
// land at the coordinates of the site's live SVGs in the desktop viewport.
constexpr int forsk[10]={1541,5454,2937,7947,4807,7766,4034,4519,4771,781};
V sideC(){return F.rt.xyz;}
V upC(){return F.up.xyz;}
V axis(){return -F.fw.xyz;}
V aimC(){return F.cam.xyz+F.fw.xyz*F.up.w;}
float heightC(){return focusSpan/ratio;}
void aperture(){
    if(T<2.91f||T>6.27f)return;
    float enter=A(3.01f,3.97f),leave=A(5.17f,6.07f),on=enter*(1-leave);
    float tr=A(3.96f,5.25f),rise=hold(3.07f,3.72f,5.4f,6.075f);
    F.paper.z=rise;
    F.paper.w=.55f*hold(2.94f,3.55f,5.48f,6.04f);
    float strength=hold(2.95f,3.49f,5.63f,6.16f);
    if(strength<.001f)return;
    float h=heightC(),scale=h*.0781f;
    V hubFlat=mixp(P(1021.43,394.72,3.2),P(640,282.28,4),tr);
    V held=aimC()+upC()*(h*.096f)+X*(focusSpan*.006f)-Y*(.033f*h);
    V hub=mixp(hubFlat,held,on);
    float twist=track({{3.f,-.72f},{3.88f,-.286f},{4.67f,-.017f},{5.21f,.18f},{5.75f,.79f},{6.1f,1.01f}})*on;
    float lean=track({{3.0f,.01f},{3.58f,-.489f},{4.23f,.138f},{4.88f,-.045f},{5.48f,.53f},{6.1f,0}})*on;
    float hit=flash(5.29f,.164f);
    float radius=lerp(lerp(5.64f,37.9f,tr),scale*1.076f,on)*(1+.112f*hit);
    float phase=hold(3.18f,3.63f,5.54f,5.99f);
    for(int i=0;i<10;i++){
        float offset=i-4.5f;
        float a=offset*tau*.1f*on+twist;
        V across=pitch(rol(X,a),lean), rad=pitch(rol(-Z,a),lean), norm=pitch(-Y,lean);
        V r0=mixp(P(1021.43f+offset*15.23f,407.78f,3.3f),P(640+offset*102.4f,411.8f,3.3f+23.f*on),tr);
        V flat=mixp(hubFlat,r0,1-on);
        float wave=.168f*sinf(T*2.17f+i*.71f);
        V root=flat+(held-hubFlat)*on+rad*(2.24f*scale*on)+norm*((wave+.15f)*scale*on);
        float start=3.56f+.035f*i;
        float beat=flash(start+.62f,.141f);
        float selected=B(start+.375f,start+.657f);
        float w=lerp(lerp(11.f,86.02f,tr),1.58f*scale,on);
        float length=lerp(lerp(8.66f,206.48f,tr),2.058f*scale,on);
        auto branch=[&](int d,int n){
           if(!d)return root;
           float off=((n+.5f)/float(1<<d)-.5f);
           return root+rad*(length*(d==1?.309f:.593f))+across*(w*off)+norm*(scale*(.05f*d+.11f*sinf(T+i+.79f*n))*on);
        };
        float unit=lerp(lerp(3.13f,19.07f,tr),scale,on);
        visibility=strength;
        for(int d=1;d<=2;d++){
            int index=forsk[i]>>(13-d);
            for(int j=0;j<(1<<d);j++){
                bool sel=j==index;
                V child=branch(d,j),parent=branch(d-1,j>>1);
                float step=start+.205f*(3-d);
                float at=sel?B(step,step+.21f):0;
                float tone=(sel?lerp(.47f,.99f,at):.372f);
                stroke(arc(child,parent,across*(unit*((j&1)?.148f:-.148f)),.54f),.078f*unit,at,1,1,.39f,1.1f);
                gem(child,unit*(d==1?.111f:.082f)*(1+.12f*at),tone);
                if(d==2){
                    V foot=child+rad*(length*.407f)+norm*(unit*.22f*on);
                    float width=w*.116f;
                    groupCone(child,foot,across,width,sel?lerp(.251f,.41f,at):.104f);
                    if(sel){
                        float f=((forsk[i]%2048+.5f)/2048.f-.5f);
                        V tip=foot+across*(w*.25f*f)+norm*unit*.062f;
                        stroke(straight(tip,child),unit*.075f,B(start,start+.24f),1,1,.63f);
                        tipAt(tip,unit*(.123f+.049f*flash(start)),1.f,.29f,.28f*flash(start));
                    }
                }
            }
        }
        float gather=B(4.35f+.04f*i,4.88f+.04f*i);
        V to=hub+rad*(radius*.78f*on)+X*((1-on)*offset*lerp(1.20f,9.4f,tr))+(-Z)*tr*(1-on)*12;
        Path wire=curve(root,to,.56f);
        wire.b=mixp(wire.b,root-rad*(scale*.69f)+across*(scale*.38f),on);
        wire.c=mixp(wire.c,to+rad*(scale*.52f)+across*(scale*.53f),on);
        stroke(wire,unit*.071f,gather,1,1,.392f,1.15f);
        float rootScale=lerp(lerp(2.02f,12.8f,tr),.246f*unit,on)*(1+.173f*beat);
        gem(root,rootScale,lerp(.456f,.995f,selected),.294f*beat);
        if(phase>.001f)circle(root,across,-rad,rootScale*1.3f*phase,.784f,true);
    }
    visibility=strength;
    V up=pitch(Z,lean);
    medallion(hub,radius,radius*.17f,.946f,X,up,0,.04f*hit,12);
    circle(hub,X,up,radius*1.152f,.96f);
    float flit=hold(4.76f,5.07f,5.29f,5.69f);
    visibility=strength*phase;
    circle(hub,X,up,radius*1.283f,.731f,true);
    if(flit>.001f)circle(hub,X,pitch(Z,lean+.606f*flit),radius*(1.29f+.289f*flit),.65f,true);
    visibility=1;
}
// The full desktop hypertree diagram groups 512 XMSS leaves as 8 x 64.
// Follow its three explicit binary levels. A dashed line is a WOTS-TW signature.
constexpr int slot[5]={414,187,259,186,2};
void hypertree(){
    if(T<8.55f||T>11.95f)return;
    const float lift=hold(8.69f,9.54f,11.05f,11.89f);
    const float vis=hold(8.74f,9.29f,11.49f,11.86f);
    if(vis<.001f)return;
    visibility=vis;
    F.paper.z=.998f*hold(8.78f,9.22f,11.32f,11.82f);
    F.paper.w=hold(8.79f,9.31f,11.10f,11.73f)*.57f;
    float height=heightC();
    float pitch=lerp(90.f,height*.158f,lift);
    float spread=lerp(344.f,D(.425f,.395f)*focusSpan,lift);
    float treeH=lerp(48.15f,pitch*.728f,lift);
    float unit=lerp(1.f,height/540.f,lift);
    float elev=track({{8.6f,-.05f},{9.48f,.25f},{10.27f,-.17f},{10.90f,.129f},{11.96f,0}});
    V rise=dir(mixp(Z,upC(),lift));
    V diagonal=dir(mixp(X,sideC(),lift));
    V front=dir(cross(diagonal,rise));
    V pole=mixp(P(640,435.28,4.4),aimC()-sideC()*D(.204f,.211f)*focusSpan+upC()*height*.076f,lift);
    float swing=track({{8.64f,0},{9.45f,-.68f},{10.53f,.37f},{11.01f,.16f},{11.83f,0}})*lift;
    V input=pole-rise*(pitch*2.9f);
    V med=mixp(P(640,695.28,2.5),input,lift);
    float vin=hold(8.63f,9.28f,11.19f,11.65f);
    medallion(med,unit*(6.5f+6.6f*vin),unit*2.8f,.95f,diagonal,rise,0,flash(9.24,.16f)*.084f,13);
    circle(med,diagonal,rise,unit*(9.4f+7.f*vin),.96f);
    for(int l=0;l<5;l++){
        float t=9.07f+l*.397f;
        float a=.661f*swing+.408f*lift*sinf(.53f+1.319f*l+(T-8.1f)*1.75f);
        float lean=(.109f*sinf(l*1.713f+T*1.637f)+elev)*lift;
        V right=diagonal*cosf(a)-front*sinf(a);
        V away=-front*cosf(a)-diagonal*sinf(a);
        V root=pole+rise*(pitch*(l-2.f));
        V prev=l?root-rise*pitch:med;
        int key=slot[l];
        auto node=[&](int depth,int order){
           if(!depth)return root;
           float x=((order+.5f)/(1<<depth)-.5f)*spread;
           float d=depth==9?1.f:depth*.245f;
           return root+right*x-rise*(d*treeH-lean*x*.104f)+away*(lift*treeH*.109f*sinf(order*.52f+T+l*1.86f));
        };
        float active=B(t,t+.396f),lit=flash(t+.397f,.122f);
        float pulse=flash(t+.167f,.108f);
        V leaf=node(9,key);
        float progress=B(t-.019f,t+.151f);
        stroke(curve(prev,leaf,.58f),2.78f*unit,progress,2,1,.51f,1.15f);
        for(int d=1;d<=3;d++)for(int i=0;i<(1<<d);i++){
            bool select=(key>>(9-d))==i;
            V parent=node(d-1,i/2),child=node(d,i);
            V v=child-parent;
            Path edge={child,child-v*.149f+rise*treeH*.094f,parent+v*.15f-rise*treeH*.091f,parent};
            float hit=select?B(t+.169f+.068f*(3-d),t+.255f+.068f*(3-d)):0;
            stroke(edge,unit*(select?2.43f:1.91f),hit,1,.99f,.477f,1.06f);
            gem(child,unit*(d==1?4.22f:3.01f)*(1+hit*.32f),lerp(.375f,.997f,hit));
            if(d==3){
                V foot=child-rise*(treeH*.265f);
                groupCone(child,foot,right,spread*.05625f,select?lerp(.173f,.560f,progress):.17f);
                if(select)stroke(straight(leaf,child),unit*2.04f,B(t+.11f,t+.24f),1,.98f,.55f);
            }
        }
        tipAt(leaf,unit*(4.89f+2.8f*pulse),lerp(.5f,1,progress),.166f,.21f*pulse);
        float r=unit*(5.6f+lift*1.25f+(l==4?2.77f:0))*(1+.388f*lit);
        gem(root,r,lerp(.39f,.991f,active),lit*.27f);
        if(l==4||lit>.07f)circle(root,diagonal,rise,r*(1.27f+.354f*lit),.913f);
        float orbit=hold(8.88f+.031f*l,9.36f+.08f*l,11.02f+.041f*l,11.61f+.038f*l);
        if(orbit>.003f){
            V center=root-rise*(treeH+1.7f*unit);
            float radius=spread*.527f*orbit;
            V tangent=-front+rise*(.071f*cosf(l*1.22f+T*1.87f)+.092f);
            shape(wireArc,center,diagonal*radius,tangent*(radius*.574f),rise*(radius*.517f),10,.277f+.412f*active);
            float phase=T*2.32f+1.167f*l;
            gem(center+diagonal*radius*cosf(phase)+tangent*(radius*.574f*sinf(phase)),(1.8f+1.47f*active)*unit*orbit,.87f);
        }
    }
    visibility=1;
}
struct Pose{
    float x,y,z,wide,az,el,roll,k,lens;
};
// The signature values of leaf 3 in the unbalanced FXMSS lesson. Its 32 rows
// each have 16 positions and reach the tips after 240 forward hashes in all.
constexpr int starts[32]={12,15,1,6,8,4,7,2,4,0,2,2,4,10,2,13,10,8,11,12,14,10,4,9,15,10,12,13,13,1,4,2};
constexpr int countHashes(){
    int sum=0;for(int x:starts)sum+=15-x;return sum;
}
static_assert(countHashes()==240);
struct ChainSheet{
    float spread=A(16.63f,18.12f);
    float curl=1-spread;
    float rot=PI*.5f*(1-A(16.55f,18.18f));
    float glide=hold(16.11f,17.99f,18.72f,19.96f);
    float fan=A(18.94f,19.98f);
    float returnTime=1-A(24.20f,25.80f);
    V x=tanx(rot),depth=-radial(rot);
    float rad=lerp(1.92f,1.409f,spread);
    float along(float k){return -lerp(2.04f,3.55f,spread)-(15.f-k)*.641f;}
    float angle(float i,float k){
        return curl*((15.5f-i)*tau/32.f+(1-spread)*(.048f*(k-8)+.092f));
    }
    V point(V p,float i,float k){
        float a=angle(i,k);
        float side=rad*(cosf(a)-1.f)/std::max(curl,.0001f)+rad*curl;
        float z=curl>.0001f?rad*sinf(a)/curl:rad*(15.5f-i)*tau/32.f;
        float lift=glide*(i==17?.13f:0.f);
        float relief=.092f*spread*cosf(.44f*i+T*.781f)+.241f*glide*sinf(.177f*i+.329f*k+.93f*T);
        float bow=.238f*(1-fan)*spread*sq((i-15.5f)/15.5f);
        float wave=.069f*glide*sinf(.40f*i+.266f*k+.851f*T);
        return p+x*along(k)+depth*(side+relief+bow-lift)+Z*(z-3.97f*spread+wave);
    }
    V up(float i,float k){
        float a=angle(i,k);
        return Z*cosf(a)-depth*sinf(a);
    }
};

V leaf3=P(744.55f,426.03f,1.f);
// Curl 32 ordered rows into a tube, pass through them, then land on the
// site's exact 16 x 32 desktop grid. The leaf uses the site's index for the
// entire take, including the two rows that already supply position 15.
struct Roll : ChainSheet {
    float open=A(17.32f,19.160f);
    float dock=A(18.29f,19.33f);
    float scale=lerp(23.07f,44.17f,open);
    V start(){
        V anchor=mixp(leaf3,P(910.f+3.55f*(698.f/15.f)/.641f,579.5f-3.97f*44.17f,1.2f),open);
        return anchor-Y*(177.f*hold(16.52f,17.92f,18.24f,19.34f));
    }
    V at(float i,float k){
        V main=point(O,i,k);
        float breadth=lerp(23.07f,(698.f/15.f)/.641f,open);
        V q=start()+V{main.x*breadth,main.y*scale,main.z*scale};
        V actual=P(212.f+k*(698.f/15.f),390.109375f+i*12.21875f,1.2f);
        return mixp(q,actual,dock);
    }
    V target(){
        float down=track({{15.28f,0.f},{15.64f,-1.34f},{16.08f,-3.1f},{16.57f,-4.96f},{17.13f,-6.31f}});
        V startPoint=start()+x*(down*scale);
        V close=at(17,8)+x*(scale*track({{17,.09f},{17.88f,.07f},{19.74f,.563f}}))
          -Z*(scale*track({{17,.015f},{17.91f,.542f},{19.95f,.661f}}));
        return mixp(startPoint,close,A(16.70f,17.72f));
    }
};
Pose blend(Pose,Pose,float);
void guide(Pose&cam){
    if(T<=15.19f||T>=20.30f)return;
    Roll m;
    V aim=m.target();
    float h=track({{15.20f,21.f},{15.62f,11.73f},{16.18f,10.44f},{16.76f,7.64f},{17.33f,3.35f},{18.11f,3.09f},{19.64f,5.51f},{20.32f,8.10f}});
    float k=track({{15.24f,1.57f},{15.58f,1.18f},{16.23f,.84f},{16.94f,.663f},{17.53f,.89f},{18.74f,1.597f},{20.1f,1.96f}});
    float phi=track({{15.21f,-.173f},{15.63f,-.087f},{16.08f,0},{16.78f,.013f},{17.58f,-.526f},{18.49f,-.269f},{19.76f,.372f},{20.81f,.202f}});
    float el=track({{15.23f,-.104f},{15.91f,.004f},{16.76f,-.005f},{17.57f,.097f},{18.61f,.122f},{19.77f,-.18f},{21.19f,.061f}});
    float roll=track({{15.22f,.054f},{15.62f,.058f},{15.89f,.509f},{16.96f,-.371f},{17.58f,-.285f},{18.33f,-.038f},{19.64f,.072f},{20.54f,-.075f}});
    float iris=track({{15.33f,.008f},{15.84f,.005f},{16.49f,.002f},{17.08f,.009f},{17.62f,.011f},{18.17f,.02f},{20.18f,.01f}});
    float coeff=lerp(D(1.173f,1.31f),D(1.20f,1.68f),m.open);
    Pose next={aim.x,-aim.z,-aim.y,m.scale*h*coeff,phi,el,roll,k/coeff,iris};
    cam=blend(cam,next,hold(15.28f,15.82f,19.17f,20.30f));
}
void openedLeaf(){
    if(T<15.38f||T>24.85f)return;
    Roll M;
    float rise=hold(15.49f,16.22f,19.30f,19.88f);
    F.paper.z=rise;
    F.paper.w=.52f*hold(15.5f,15.82f,18.29f,19.37f);
    float star=hold(15.416f,15.739f,17.44f,18.10f);
    if(star>.001f){
        // Lift the two spinning rings clear of the glass at every angle.
        V key=M.start()-Y*(25.4f*hold(15.53f,16.054f,16.71f,17.28f));
        visibility=star;
        float radius=lerp(19.0f,16.9f,A(15.61f,16.62f))*(1+.095f*flash(15.828f,.152f));
        medallion(key,radius,2.45f,.99f,X,Z,0,.07f*flash(15.72f,.28f));
        circle(key,X,Z,1.217f*radius,.97f);
        float spin=hold(15.58f,16.11f,17.33f,17.88f);
        if(spin>.002f){
           circle(key,tanx(spin*.52f),Z,radius*(1.1f+.72f*spin),.739f,true);
           circle(key,X,pitch(Z,.46f*spin),radius*(1.15f+.992f*spin),.647f,true);
        }
    }
    float life=hold(15.43f,15.82f,19.30f,19.88f);
    if(life>.0001f){
        for(int i=0;i<32;i++){
            int start=starts[i];
            float prop=i/31.f;
            float glow=flash(18.58f+prop*.41f,.354f);
            float picked=hold(17.94f,18.60f,18.965f,19.52f);
            float wrap=hold(15.31f,15.86f,17.09f,17.95f);
            float emphasis=hold(17.41f,18.14f,18.85f,19.97f);
            V last=O;
            float prev=0.f;
            for(int k=0;k<16;k++){
                float delay=(15-k)*.021f+.036f*sinf(i*.191f);
                float form=A(15.37f+delay,15.91f+delay);
                if(form<.001f)continue;
                bool skip=k<start,stripe=k==start;
                float ghost=skip?A(17.08f,18.07f):0;
                V base=M.at(i,k);
                V q=mixp(M.start()+M.x*.41f,base,form);
                V vert=M.up(i,k),forward=dir(cross(M.x,vert));
                float tone=lerp(.66f+.29f*cosf(.72f*k+T*3.3f),.125f,M.spread);
                if(stripe)tone=.997f;
                float big=1+emphasis*(stripe?.175f:.016f)+(stripe?.115f*glow:0);
                float w=lerp(.212f,.168f,M.spread)*big*M.scale;
                float h=lerp(.141f,.0775f,M.spread)*big*M.scale;
                float d=lerp(.105f,.058f,M.spread)*M.scale;
                w=lerp(w,10.38f,M.dock);h=lerp(h,3.70f,M.dock);d=lerp(d,.44f,M.dock);
                float shift=1.38f*(1-form)+.062f*sinf(T*.92f+.41f*k+.23f*i)*(1-M.dock);
                V u=vert*cosf(shift)+forward*sinf(shift);
                V n=dir(cross(M.x,u));
                float light=!stripe?(.09f+.072f*cosf(.75f*k+T*4.f))*wrap:0;
                visibility=std::min(1.f,form*2)*life;
                if(ghost<.999f){
                    shape(lozenge,q,M.x*(w*form*(1-ghost*.58f)),u*(h*form*(1-ghost)),n*(d*form*(1-ghost)),stripe?8:9,tone,-1,light);
                    if(i==17&&stripe&&picked>.0001f){
                        visibility*=picked;
                        shape(wireArc,q+n*d*1.2f,M.x*w*1.404f,u*h*1.55f,n*w,10,.927f);
                        visibility=life;
                    }
                }
                if(ghost>.002f)cord(straight(q-M.x*.093f*M.scale,q+M.x*.093f*M.scale),.015f*M.scale*ghost,.09f);
                if(k>0&&prev>.062f){
                    float dim=skip||stripe?1-A(17.10f,18.15f):1;
                    if(dim>.0005f)cord(straight(last,q),lerp(.038f,.0165f,M.spread)*M.scale*dim*form,lerp(.366f,.25f,M.spread));
                }
                last=q;prev=form;
            }
        }
    }
    visibility=1;
}
// Let a polished edge catch the light on the leading value of each true row.
// The key-generation pulse is a continuous extension of src/TipFlow.tsx.
void tipFlow(){
    if(T<19.805f || T>25.05f)return;
    float spin=(T-19.945f)/.153f;
    float level=std::max(0.f,std::min(15.f,floorf(spin)+S(0.f,.96f,spin-floorf(spin))));
    float on=hold(19.82f,20.27f,23.70f,24.31f);
    float lines=hold(23.43f,23.56f,24.09f,24.59f);
    const float hub=1094.f,center=579.5f,tip=910.f,step=698.f/15;
    for(int i=0;i<32;i++){
        float k=std::min(15.f,starts[i]+level);
        float y=390.109375f+i*12.21875f;
        float pos=212.f+k*step;
        float rise=S(14.35f,15.f,k);
        float burst=flash(22.057f+i*.015f,.19f);
        float lum=flash(19.945f+(15-starts[i])*.153f,.18f);
        V p=P(pos,y,2.15f);
        if(on>.0001f){
            visibility=on*(.84f+.16f*rise);
            float size=1.f+.32f*burst;
            if(starts[i]!=15){
                shape(lozenge,p,X*(size*(6.6f+rise*3.95f)),Z*(size*(3.25f+rise*.55f)),-Y*(1.36f+lum),9,.87f+.12f*rise,-1,lum*.19f+burst*.09f);
            }else{
                shape(lozenge,p,X*(size*10.55f),Z*(size*3.8f),-Y*1.69f,8,.97f);
            }
            if(i==9){
                shape(wireArc,p-Y*1.8f,X*15.75f,Z*6.2f,-Y*9.f,10,1.f);
            }
        }
        if(lines>.0001f){
            float progress=B(23.52f+.0053f*i,23.953f+.0053f*i);
            float endY=center+.7f*(i-15.5f);
            Path track{P(tip+6.f,y,1.89f),P(998.48f,y,2.11f),P(979.52f,endY,2.36f),P(1060.f,endY,1.98f)};
            visibility=lines;
            stroke(track,.791f,progress,1,.85f,-1,1.29f);
        }
    }
    visibility=hold(24.00f,24.125f,24.61f,25.016f);
    auto keyRay=[&](float a,float b,V p,V q){
        stroke(straight(p,q),2.05f,B(a,b),1,.965f,-1,1.45f);
    };
    keyRay(24.07f,24.225f,P(hub,560.f,1.81f),P(hub,505.5f,1.81f));
    keyRay(24.203f,24.329f,P(hub,461.f,1.81f),P(hub,350.f,1.81f));
    keyRay(24.325f,24.613f,P(hub,350.f,1.81f),P(709.75f,350.f,1.81f));
    keyRay(24.605f,24.749f,P(709.75f,350.f,1.81f),P(709.75f,246.f,1.81f));
    visibility=hold(24.68f,24.75f,24.82f,25.05f);
    circle(P(709.75f,229.f,1.81f),X,Z,19.f+31.f*B(24.68f,25.12f),.95f,true);
    visibility=1;
}
struct Move{float t;Pose v;};
Pose blend(Pose a,Pose b,float t){
    return {lerp(a.x,b.x,t),lerp(a.y,b.y,t),lerp(a.z,b.z,t),lerp(a.wide,b.wide,t),lerp(a.az,b.az,t),
            lerp(a.el,b.el,t),lerp(a.roll,b.roll,t),lerp(a.k,b.k,t),lerp(a.lens,b.lens,t)};
}
Pose path(std::initializer_list<Move> keys){
    auto p=keys.begin(),end=keys.end()-1;
    if(T<=p->t)return p->v;if(T>=end->t)return end->v;
    while(T>p[1].t)p++;
    auto value=[&](float Pose::*m){
        auto tangent=[&](auto k){
            if(k==keys.begin()||k==end)return 0.f;
            float da=(k->v.*m-k[-1].v.*m)/(k->t-k[-1].t),db=(k[1].v.*m-k->v.*m)/(k[1].t-k->t);
            return da*db>0?2.f*da*db/(da+db):0.f;
        };
        float dt=p[1].t-p->t,a=sat(p->t,p[1].t,T);
        return lerp(p->v.*m,p[1].v.*m,a*a*(3-2*a))+dt*a*(1-a)*((1-a)*tangent(p)-a*tangent(p+1));
    };
    return {value(&Pose::x),value(&Pose::y),value(&Pose::z),value(&Pose::wide),value(&Pose::az),value(&Pose::el),value(&Pose::roll),value(&Pose::k),value(&Pose::lens)};
}
Pose travel(){
    return path({
      {0,{348,D(136,162),0,D(551,611),-.119,.033,.026,1.795,.004}},
      {.38,{356,D(144,168),0,D(579,642),-.163,.044,.018,1.82,.005}},
      {1.32,{640,493,0,D(1617,1916),-.248,.179,-.042,2.05,.003}},
      {1.62,{672,459,0,D(1514,1822),-.158,.144,-.024,1.96,.003}},
      {2.23,{891,D(334,368),0,D(465,521),.091,.087,.022,1.51,.007}},
      {2.57,{891,D(342,369),0,D(446,475),.045,.079,.013,1.74,.006}},
      {2.89,{899,D(346,370),0,D(449,467),-.049,.066,-.009,1.66,.006}},
      {3.09,{961,383,9,D(385,457),-.143,.077,-.04,1.46,.006}},
      {3.43,{1005,410,58,D(262,330),-.278,-.065,-.185,1.55,.012}},
      {4.54,{824,410,103,D(527,652),.27,.081,.03,1.62,.008}},
      {5.52,{645,405,116,D(745,946),.222,.18,.094,1.4,.009}},
      {5.96,{640,424,0,D(1139,1261),.169,.208,-.035,1.95,.005}},
      {6.27,{640,405,0,D(1189,1286),.060,.18,-.035,1.83,.004}},
      {6.75,{641,316,24,D(619,746),-.15,-.05,-.003,1.57,.007}},
      {7.14,{636,382,109,D(603,694),-.13,.004,.022,1.63,.004}},
      {7.86,{592,475,98,D(445,510),.106,.119,-.012,1.76,.008}},
      {8.53,{640,401,0,D(1242,1413),.137,.149,-.039,2.13,.004}},
      {8.84,{670,422,19,D(1223,1403),.05,.107,-.025,1.8,.005}},
      {9.33,{640,488,217,D(739,930),-.225,.13,-.184,1.2,.008}},
      {10.46,{640,416,265,D(804,1041),.62,-.174,.075,1.47,.012}},
      {11.37,{640,442,174,D(850,1078),.15,.056,.049,1.8,.005}},
      {11.79,{620,460,0,D(1462,1785),-.181,.165,-.028,1.91,.004}},
      {12.13,{703,321,0,D(1110,1280),-.215,.064,-.044,1.81,.005}},
      {12.66,{778,196,65,D(487,586),.162,-.032,.015,1.47,.008}},
      {13.32,{783,178,103,D(368,488),.101,.022,.013,1.66,.004}},
      {13.96,{429,187,0,D(791,956),-.135,.121,-.05,1.55,.005}},
      {14.28,{299,171,0,D(407,497),-.108,.099,-.037,1.56,.005}},
      {14.84,{640,438,0,D(1263,1468),.106,.028,.032,1.83,.005}},
      {15.12,{669,461,0,D(1102,1296),.17,.032,.029,1.59,.005}},
      {15.62,{746,425,4,D(328,405),-.202,-.099,-.134,1.21,.009}},
      {16.5,{742,457,110,D(254,311),.09,.04,.42,.95,.015}},
      {17.89,{580,579,0,D(248,303),-.25,.137,-.097,1.46,.012}},
      {19.29,{537,581,0,D(314,384),.286,.17,.028,1.52,.010}},
      {20.45,{484,562,0,D(669,749),.21,-.113,.04,1.71,.006}},
      {21.44,{632,477,0,D(1262,1444),-.069,.079,-.04,1.91,.003}},
      {22.16,{660,467,0,D(1160,1339),-.148,.093,-.018,1.83,.004}},
      {22.74,{971,562,0,D(606,715),.016,.079,-.023,1.63,.006}},
      {23.41,{1018,586,0,D(403,520),.145,.024,.04,1.54,.006}},
      {24.09,{990,481,0,D(576,693),.239,-.065,.052,1.57,.007}},
      {24.72,{743,351,0,D(962,1083),-.134,.153,-.03,1.62,.006}},
      {25.44,{644,421,0,D(1307,1510),.158,.105,.035,1.81,.004}},
      {26.01,{640,618,0,D(314,381),.056,-.01,.016,1.62,.005}},
      {26.32,{640,624,0,D(299,364),-.082,-.03,-.012,1.57,.006}},
      {27.13,{250,103,0,D(512,619),-.269,.113,-.071,1.21,.007}},
      {27.60,{357,217,0,D(591,701),-.14,.054,-.047,1.4,.006}},
      {28.42,{636,411,0,D(1322,1560),.22,.156,.045,2.00,.003}},
      {29.18,{642,367,0,D(1660,2160),.124,.095,.007,2.46,.004}},
      {30.12,{640,352,0,D(1605,2090),.018,.072,-.001,2.72,.003}}
    });
}
void scene(float t){
    T=t;F.canvas=Q{ratio,(float)W,(float)H,0};
    surface(t);
    Pose cam=travel();
    guide(cam);
    V aim=P(cam.x,cam.y,cam.z);
    focusSpan=cam.wide;
    camera(T,aim,cam.az,cam.el,cam.roll,cam.wide,cam.k,cam.lens,aim,cam.wide*2.1f,V{-1.2,-1.67,1.6});
    hardware();
    raisedUI();
    aperture();
    hypertree();
    openedLeaf();
    tipFlow();
}
