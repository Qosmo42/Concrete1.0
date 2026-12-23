#pragma once
// x to the right, y into the frame, z up. All geometry shares one continuous camera.
float T,visibility,focusSpan;
constexpr V FKey={6.85f,0,-3.12f};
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
    Mesh& m=style==2||r>.051f?stem:r>.008f?thread:silk;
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
float rise(){return A(6.35,8.45);}
float layerZ(int l){return FKey.z+lerp(1.79f,4.42f,rise())+lerp(1.73f,3.43f,rise())*l;}
float topZ(){return layerZ(4);}
V commonKey(){return V{0,0,topZ()+3.59f+.91f*rise()};}
V aroot(){return V{-4.54f,0,topZ()};}
V broot(){return V{FKey.x,0,topZ()};}
float stepSF(){return A(12.36f,13.97f);}
V joint(int n){
    if(!n)return aroot();
    float expand=stepSF(),i=n;
    return aroot()+V{-1.149f*i-(.55f*i-.32f*sinf(1.12f*i+.64f*T))*expand,
        (.21f+1.55f*expand)*sinf(i*.86f+.45f*T),-i*(1.31f+.575f*expand)};
}
V whichLeaf(int i){
    if(i==7)return joint(7);
    float exp=stepSF();
    return joint(i)+V{1.14f+.59f*exp,-.12f-exp*(.48f+.52f*cosf(T*.64f+i)),
        -1.31f-.575f*exp};
}
V hero(){return whichLeaf(chosenLeaf);}

// The two visible forks are the high bits. Each fluted fan represents 2^11 leaves.
constexpr int forsk[10]={1541,5454,2937,7947,4807,7766,4034,4519,4771,781};
void forest(){
    float broad=A(2.09f,3.86f);
    float fan=A(2.24f,4.18f);
    float open=A(2.48f,3.94f)*(1-A(6.75f,8.19f));
    float wheel=track({{1.97f,0},{3.62f,-.519f},{4.88f,-.117f},{6.35f,.197f},{7.75f,1.49f},{10,1.85f}});
    float lean=track({{1.9f,0},{3.04f,-.344f},{4.53f,.137f},{5.91f,-.055f},{7.47f,-1.30f},{8.98f,-1.41f}});
    float tighten=1-A(6.27f,7.66f)*.503f;
    float compact=1-A(6.23f,7.94f)*.38f;
    float show=1-A(12.06f,13.24f);
    float barrel=hold(3.62f,4.32f,5.79f,6.91f);
    float med=hold(2.03f,3.6f,6.49f,7.58f);
    float pulse=flash(6.32f,.21f);
    float r=(.56f+.754f*med+.107f*pulse);
    V seat=FKey-Y*(.40f*hold(6.29f,6.83f,7.02f,7.57f))+pitch(-Y,lean)*(.664f*med)+Z*(.569f*A(6.65f,7.69f));
    visibility=show;
    if(show<=0)return;
    for(int i=0;i<10;i++){
        visibility=show*(1-A(6.61f+.02f*i,7.10f+.026f*i));
        float s=i-4.5f;
        float a=fan*s*tau/10.f+wheel;
        auto rotate=[&](V v){return pitch(rol(v,a),lean);};
        V outward=rotate(-Z), across=rotate(X), normal=rotate(-Y);
        float ripple=sinf(T*1.91f+.8f*i)*.21f*broad;
        V point=FKey+X*(s*.849f)*(1-fan)+outward*lerp(.947f,2.67f,broad)*tighten+normal*(ripple+.19f*broad);
        float begin=3.32f+i*.063f;
        float fire=begin+.755f;
        float fired=B(fire-.19f,fire+.08f),charged=1-A(1.90f,3.43f);
        float active=std::max(charged,fired);
        float beat=flash(fire,.142f)+flash(1.36f+.062f*i,.17f);
        float w=lerp(.64f,1.88f,broad)*compact;
        float h=lerp(.371f,1.67f,broad)*compact;
        V dl=outward*h+normal*(.47f*open);
        auto branch=[&](int d,int n){
            if(!d)return point;
            float off=((n+.5f)/float(1<<d)-.5f);
            return point+dl*(.50f*d)+across*w*off*(d==1?1.13f:1.f)+normal*open*.146f*sinf(i+.61f*n+T);
        };
        for(int depth=1;depth<=2;depth++){
            int match=forsk[i]>>(13-depth);
            for(int j=0;j<(1<<depth);j++){
                float unfold=depth==1?1.f:open;
                if(unfold<.002f)continue;
                V parent=branch(depth-1,j/2);
                V child=mixp(parent,branch(depth,j),unfold);
                bool selected=match==j;
                float at=begin+.27f*(3-depth);
                float flow=selected?std::max(charged,B(at,at+.27f)):0;
                float s0=selected?std::max(charged,B(at-.16f,at+.04f)):0;
                float r=lerp(.059f,.060f,broad)*compact*unfold;
                Path edge=arc(child,parent,across*(-.16f+.32f*(j%2)),.66f*open);
                stroke(edge,r*1.35f,flow,1,1,.46f,1.22f);
                gem(child,unfold*compact*(depth==1?.120f:.086f)*(1+.127f*s0),lerp(.367f,.985f,s0));
                if(depth==2){
                    V foot=child+outward*(.55f*unfold*compact)+normal*.39f*open;
                    float side=.191f*compact*unfold;
                    groupCone(child,foot,across,side,lerp(.105f,.43f,s0));
                    if(selected){
                        V leaf=foot+across*(side*((forsk[i]%2048+.5f)/1024.f-1.f))+normal*.065f;
                        float ignition=B(begin,begin+.28f);
                        stroke(straight(leaf,child),.073f*compact*unfold,ignition,1,1,.68f);
                        tipAt(leaf,unfold*compact*(.115f+.038f*flash(begin)),1,.4f,.25f*flash(begin));
                    }
                }
            }
        }
        // In order around a single hub. Each root contributes to this one hash.
        float go=4.91f+.053f*i;
        float flow=std::max(charged,B(go,go+.91f));
        V dock=seat+outward*(.79f*r*fan)+X*(s*.046f)*(1-fan);
        Path inlet={point,point-outward*(.34f+.59f*fan)+across*.63f*fan+normal*.22f*fan,
            dock+outward*.37f*fan+across*.59f*fan+normal*.072f*fan,dock};
        stroke(inlet,lerp(.061f,.076f,open),flow,1,1,.42f,1.13f);
        float scale=lerp(.186f,.314f,broad)*(1+.265f*beat)*compact;
        gem(point,scale,lerp(.38f,1,active),.30f*beat);
        if(barrel>.001f)circle(point,across,-outward,scale*1.32f*barrel,.60f,true);
    }
    float flip=lean*(1-A(6.38f,7.59f));
    V up=pitch(Z,flip);
    visibility=show;
    medallion(seat,r,.171f,.963f,X,up,0,.068f*pulse,12);
    circle(seat,X,up,r*1.129f,.98f);
    if(med>.002f){
        visibility*=med;
        circle(seat,X,up,r*1.253f,.78f,true);
        float sweep=hold(5.66f,6.04f,6.34f,7.13f);
        if(sweep>.001f)circle(seat,X,pitch(Z,flip+.55f*sweep),r*(1.235f+.318f*sweep),.49f,true);
    }
}

// A single XMSS cross section in each layer. The two explicit levels terminate
// in four groups of 128 leaves. Dashes link a lower root to its WOTS-TW signature.
constexpr int slot[5]={414,187,259,186,2};
V levelRoot(int l){
    return V{FKey.x,0,layerZ(l)};
}
float towerSweep(){return hold(6.15f,7.4f,11.41f,12.44f);}
float bearing(int l) {
    return .73f*atan2f(F.rt.y,F.rt.x)*towerSweep()+(.58f*sinf(.94f*(T-7.4f)+l*1.33f)+.203f*cosf(T*1.49f-l*.59f))*towerSweep();
}
void hypertree(){
    float startScale=1-A(2.31f,3.38f);
    float chapter=hold(6.31f,7.58f,12.04f,13.44f);
    if(T>14.f||chapter+startScale==0)return;
    float expand=rise(),bloom=hold(6.16f,7.72f,12.1f,13.21f);
    for(int l=0;l<5;l++){
        float at=7.42f+.915f*l;
        float unfold=A(at-1.14f,at-.29f);
        float show=startScale+unfold*(1-A(12.06f+.18f*l,13.24f+.129f*l));
        if(show<=0)continue;
        visibility=show;
        V root=levelRoot(l);
        V prior=l?levelRoot(l-1):FKey+Z*(.569f*A(6.65f,7.69f));
        float angle=bearing(l);
        V x=tanx(angle),front=radial(angle);
        float w=(8.04f-.49f*l)+(4.52f+.59f*l)*expand;
        float height=lerp(1.016f,1.844f,expand);
        float fan=lerp(.302f,.66f,expand);
        float scale=lerp(.95f,1.07f,expand);
        float one=std::max(startScale,unfold);
        auto node=[&](int d,int i){
            if(d==0)return root;
            float p=(i+.5f)/float(1<<d)-.5f;
            return root+x*(p*w*one)+front*((.068f+.13f*expand)*sinf(T*.83f+i*2.3f+l*.6f)*one)-Z*(height*d*.5f*one);
        };
        int index=slot[l],chosen=index>>7;
        float rootBeat=flash(at+.87f,.132f);
        float active=std::max(startScale,B(at+.754f,at+.934f));
        float pitchWidth=w/8.f;
        float tipWidth=pitchWidth*.901f;
        V group=node(2,chosen);
        V picked=group-Z*fan+x*((((index%128)+.5f)/128.f-.5f)*2*tipWidth)+front*(.47f*scale);
        float dash=B(at,at+.36f);
        float arrival=std::max(startScale,dash);
        Path bridge={prior,prior+Z*((picked.z-prior.z)*.54f),
            picked-Z*((picked.z-prior.z)*.54f),picked};
        stroke(bridge,.11f*scale,arrival,2,1,.42f,1.18f);
        for(int d=2;d>=1;d--)for(int j=0;j<(1<<d);j++){
            V p=node(d,j);
            bool highlight=(index>>(9-d))==j;
            float from=at+.486f+(2-d)*.19f;
            float k=highlight?std::max(startScale,B(from,from+.211f)):0.f;
            float lit=highlight?std::max(startScale,B(from-.092f,from+.046f)):0.f;
            V parent=node(d-1,j/2);
            Path route=arc(p,parent,front*expand*(.32f+.11f*sinf(T+l+j)));
            stroke(route,(highlight?.111f:.095f)*scale*one,k,1,1,.447f,1.19f);
            if(d==2){
                float f=lerp(.158f,.505f,lit);
                V below=p-Z*fan*one;
                groupCone(p,below,x,tipWidth*one,f);
                if(highlight){
                    float tipFlow=std::max(startScale,B(at+.321f,at+.525f));
                    stroke(straight(picked,p),.108f*scale,tipFlow,1,1,.54f);
                    tipAt(picked,(.174f+.062f*flash(at+.342f))*scale,
                        lerp(.45f,1.f,arrival),angle+.55f,.28f*flash(at+.39f));
                }
            }
            gem(p,scale*(d==1?.176f:.157f)*one*(1+.35f*lit),lerp(.34f,1.f,lit));
        }
        // The metallic rails act as level markers, separate from the signed links.
        float orbit=bloom*unfold;
        if(orbit>.003f){
            V hub=root-Z*((height+fan)*one+.057f);
            float radius=.553f*w*orbit;
            V y=pitch(Y,.076f*cosf(l*.94f+.57f*T));
            shape(wireArc,hub,X*radius,y*radius*.51f,Z*radius*.64f,10,.22f+.556f*active,0,0);
            float dashAngle=-2.88f+.41f*l-.997f*T;
            for(int q=0;q<2;q++){
                float a=dashAngle+q*PI;
                V point=hub+X*(radius*cosf(a))+y*(radius*.51f*sinf(a));
                gem(point,(.078f+.072f*rootBeat)*orbit,.49f+.39f*active,.19f*rootBeat);
            }
        }
        float r=scale*(.267f+(l==4?.161f:0.f))*(1+.366f*rootBeat+.185f*active);
        gem(root,r,lerp(.34f,1.f,active),.29f*rootBeat);
        if(l==4)circle(root,tanx(.17f*expand),Z,1.345f*r,.92f);
    }
}
// Both roots are separate fields of the shared public key.
void crossbar(){
    if(T>=15.f)return;
    float late=hold(11.78f,12.72f,13.13f,14.45f);
    float start=1-A(2.15f,3.28f);
    float visibility0=start+late;
    if(visibility0<=0)return;
    V key=commonKey();
    V top=key-Z*.945f;
    V left=aroot(),right=broot();
    visibility=visibility0;
    float impulse=flash(12.86f,.31f);
    tag(key,3.44f,1.034f,.332f,3,.95f);
    for(int dir:{1,-1}){
        V target=dir>0?right:left;
        float t=dir>0?B(-.17f,.63f):B(-.22f,.55f);
        Path arm=curve(top,target,.58f);
        cord(arm,.088f+.039f*late,.885f);
        if(t>0&&t<1)gem(arm.at(t),.163f,1,.41f);
        if(dir<0&&impulse>.025f){
            float move=B(12.71f,13.44f);
            if(move>0&&move<1)gem(arm.at(move),.192f,1,.285f);
        }
    }
}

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
    float glide=hold(16.11f,17.99f,20.04f,21.67f);
    float fan=A(20.05f,21.58f);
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
void chains(V p){
    ChainSheet M;
    float initial=A(15.08f,15.86f);
    if(initial==0)return;
    float step=15.f*sat(19.94f,22.24f,T);
    float now=floorf(step)+S(.013f,.91f,step-floorf(step));
    float tipFocus=hold(21.00f,21.84f,23.81f,24.63f);
    float die=1-A(24.67f,25.74f);
    V hub=p-Z*3.97f;
    float tower=hold(20.88f,21.57f,24.94f,25.49f);
    for(int i=0;i<32;i++){
        int start=starts[i];
        float prop=(float)i/31.f;
        float leading=std::min(15.f,now+start);
        float row=15.5f-i;
        V tip=M.point(p,i,15);
        V pin=M.point(p,i,start);
        V route=M.point(p,i,leading);
        float arrive=S(14.10f,15.f,leading);
        float wrap=hold(15.16f,15.93f,17.06f,17.93f);
        float emphasis=hold(17.31f,18.17f,20.14f,21.57f);
        float selected=i==17?emphasis:0;
        float gather=B(22.53f+.40f*prop,23.51f+.40f*prop);
        float bloom=flash(18.67f+prop*.317f,.36f);
        V rail=M.depth;
        float spread=M.spread;
        float previous=0;
        V last=O;
        for(int k=0;k<16;k++){
            float advance=15-k;
            float delay=(15-k)*.023f+.051f*sinf(i*.21f);
            float form=A(15.15f+delay,15.92f+delay);
            float gone=1-A(24.44f+(k/15.f)*.44f,25.25f+(k/15.f)*.44f);
            if(form*gone<.001f)continue;
            bool skipped=k<start,stripe=k==start;
            float ghost=skipped?A(17.10f,18.15f):0;
            V base=M.point(p,i,k);
            V q=mixp(p+M.x*.02f,base,form);
            V vert=M.up(i,k),forward=dir(cross(M.x,vert));
            float tone=lerp(.66f+.29f*cosf(.72f*k+T*3.3f),.125f,M.spread);
            float lit=!skipped?S(-.27f,.08f,leading-k):0;
            float spark=step>0&&!skipped?(1-arrive)*expf(-sq((k-leading)/.41f)):0;
            float atEnd=k==15?arrive:0;
            if(!stripe&&!skipped)tone=lerp(tone,.646f+.25f*spark+.31f*atEnd,lit);
            if(!stripe)tone=lerp(tone,k==15?.993f:.17f,tipFocus*lit*(k==15?1.f:.67f));
            if(stripe)tone=.997f;
            float r=(1.f+.194f*spark+atEnd*(.17f+.185f*tipFocus+.161f*flash(22.53f+.40f*prop,.16f)));
            float big=1+emphasis*(stripe?.175f:.016f)+(stripe?.115f*bloom:0)+selected*.064f;
            float w=lerp(.212f,.168f,spread)*big*r;
            float h=lerp(.141f,.0775f,spread)*big*r;
            float d=lerp(.105f,.058f,spread)*(1+.39f*spark);
            float shift=1.38f*(1-form)+.062f*sinf(T*.92f+.41f*k+.23f*i)*(1-M.fan);
            V u=vert*cosf(shift)+forward*sinf(shift);
            V n=dir(cross(M.x,u));
            float scale=form*(1-.32f*(1-gone));
            float light=(!stripe?(.09f+.072f*cosf(.75f*k+T*4.f))*wrap:0)+.229f*spark;
            visibility=std::min(1.f,form*2)*gone;
            if(ghost<.999f){
                shape(lozenge,q,M.x*(w*scale*(1-ghost*.58f)),u*(h*scale*(1-ghost)),n*(d*scale*(1-ghost)),
                    stripe?8:9,tone,-1,light);
            }
            if(ghost>.002f)cord(straight(q-M.x*.074f,q+M.x*.074f),.015f*ghost,.062f);
            if(k>0&&previous>.06f){
                float dim=skipped||stripe?1-A(17.10f,18.15f):1;
                if(dim>.0005f){
                    cord(straight(last,q),lerp(.038f,.0165f,M.spread)*dim*scale,lerp(.366f,.27f,M.spread));
                    if(leading>k-1&&k>start)cord(straight(last,q),.022f,.934f,clamp1(leading-(k-1)));
                }
            }
            last=q;previous=form;
        }
        visibility=die;
        if(i==17&&selected>.004f){
            float focus=hold(18.04f,18.83f,20.59f,21.23f);
            if(focus>.001f){
                visibility=focus;
                V u=route-Y*.102f;
                shape(wireArc,u,M.x*.326f,Z*.150f,-Y*.296f,10,.916f,-1,.083f);
            }
        }
        visibility=die;
        if(step>0&&leading<14.988f){
            gem(route+dir(cross(M.x,M.up(i,leading)))*.1f,.093f+.022f*selected,1,.469f);
        }
        float lift=S(20.36f,21.20f,T);
        if(lift>.0001f&&die>.0001f){
            V seat=hub+V{-1.24f,0,row*.0181f};
            Path inlet={tip,tip+X*1.09f-Y*.177f,seat-X*.865f-Y*.177f,seat};
            float collect=gather;
            visibility=die;
            cord(inlet,.0152f,.158f+.106f*arrive,lift);
            if(collect>0){
                cord(inlet,.0245f,.921f,collect);
                if(collect<1)gem(inlet.at(collect),.099f*B(22.45f,22.64f),.989f,.219f);
            }
        }
    }
    if(tower>.001f){
        visibility=tower;
        float compress=1+.108f*flash(23.97f,.164f);
        tag(hub,1.309f*compress,.608f*compress,.222f,5,.89f,tower);
        float send=B(23.98f,24.56f);
        V from=hub+Z*.53f;
        stroke(straight(from,p),.057f,send,1,.987f,.283f,1.34f);
    }
}

// Seven successive forks and eight leaves in the unbalanced FXMSS example.
void stateful(){
    float initial=1-A(2.29f,3.14f);
    float middle=hold(11.96f,12.71f,15.06f,16.20f);
    float open=A(15.13f,16.21f);
    visibility=initial+middle;
    if(visibility>0){
        float exp=stepSF();
        float size=lerp(.816f,1.f,exp);
        float select=B(13.92f,14.95f);
        float dark=lerp(.858f,.306f,select);
        for(int d=0;d<=6;d++){
            V p=joint(d),q=joint(d+1),b=whichLeaf(d);
            float pulse=flash(.47f+.122f*d,.18f)+flash(12.93f+.165f*d,.16f);
            gem(p,((d?.278f:.470f)+.048f*pulse)*size,d?dark:.97f,.19f*pulse);
            if(d==0)circle(p,X,Z,.666f*size,.874f);
            Path trunk=curve(p,q,.52f);
            Path leaf=curve(p,b,.47f);
            float amount=d<chosenLeaf?B(14.02f+d*.174f,14.29f+d*.174f):0;
            stroke(trunk,.143f*size,amount,1,1,dark);
            if(d!=chosenLeaf)cord(leaf,.103f*size,dark);
            if(d==chosenLeaf){
                stroke(leaf,.119f*size,B(14.52f,14.92f),1,1,.698f);
            }
        }
        for(int i=0;i<8;i++){
            if(i==chosenLeaf)continue;
            V p=whichLeaf(i);
            float phase=flash(13.08f+.165f*i,.199f)+flash(.72f+.118f*i,.18f);
            float rad=.57f*size*(1+.153f*phase);
            gem(p,rad,.928f-.316f*select,.28f*phase);
            // A single plain bead per WOTS+C key. Only the chosen one opens.
        }
    }
    float heroShow=initial+hold(12.02f,12.80f,26.23f,26.58f);
    if(heroShow<=0)return;
    visibility=heroShow;
    V p=hero();
    float highlight=flash(14.91f,.24f)+flash(24.54f,.22f);
    float glow=flash(15.26f,.5f)+flash(24.45f,.28f);
    float marker=hold(25.32f,26.03f,28.f,29.f);
    float size=track({{0,.399f},{12.05f,.42f},{13.92f,.589f},{15.12f,.71f},{16.57f,.70f},{18.29f,.82f},{24.60f,.822f},{25.98f,.99875f},{26.51f,.99875f},{30,.99875f}})*(1+.088f*highlight);
    float spin=track({{0,-.169f},{2.61f,.144f},{12.09f,.47f},{14.05f,-.31f},{15.27f,.14f},{16.63f,.03f},{19.1f,.02f},{21.99f,.013f},{24.17f,-.06f},{25.36f,.232f},{25.96f,0}});
    V side=tanx(spin);
    float reveal=hold(14.36f,15.46f,16.44f,17.35f);
    medallion(p,size,lerp(size*.46f,.011f,marker),1,side,Z,marker,.101f*glow);
    if(T<25.99f){
        float close=1-A(25.21f,25.96f);
        if(close>0){
            float s0=visibility;visibility*=close;
            float radius=1.255f+.175f*highlight+.168f*reveal+.342f*(1-close);
            circle(p,side,Z,size*radius,.96f,false,.089f*glow);
            float openShell=hold(14.45f,15.52f,17.58f,18.58f)+hold(24.09f,24.68f,25.26f,25.93f);
            if(openShell>0){
                circle(p,side,pitch(Z,openShell*.54f),size*(1.255f+.623f*openShell),.79f,true);
                circle(p,tanx(spin+.51f*openShell),Z,size*(1.23f+1.08f*openShell),.56f,true);
            }
            visibility=s0;
        }
    }
    if(T>14.42f&&T<25.90f)chains(p);
}

constexpr float sizeWebsite=20.f;
V logoCenter(){return hero();}
V pageCenter(){
    return logoCenter()+X*((320.f-57.5f)*sizeWebsite/640.f)-Z*((320.f-41.f)*sizeWebsite/640.f);
}
void landing(){
    if(T<25.37f)return;visibility=1;
    // Match the 3D inlay to the measured centre of the actual 47px site logo.
    V center=pageCenter()+Y*lerp(.67f,.02f,A(25.39f,26.07f));
    float w=.619f*sizeWebsite;
    shape(flat,center,X*w,Z*w,-Y,6,1);
}
void finalMove(V& target,float& phi,float& el,float& roll,float& wide,float& k,float& iris){
    if(T<14.71f)return;
    ChainSheet M;
    V p=hero();
    float mix=A(14.74f,15.81f);
    float down=track({{15.06f,0},{15.64f,-1.34f},{16.08f,-3.1f},{16.57f,-4.96f},{17.13f,-6.31f}});
    float close=A(16.7f,17.72f);
    V center=M.point(p,17,8)+M.x*track({{17,.09f},{17.88f,.07f},{19.7f,.619f},{20.91f,1.442f}})-Z*track({{17,.015f},{17.91f,.592f},{19.98f,.655f},{20.89f,1.32f}});
    V shot=mixp(p+M.x*down,center,close);
    V key=p+V{track({{20,-6.17f},{21.68f,-6.01f},{22.68f,-5.94f},{23.58f,-5.58f},{23.88f,-4.68f},{24.66f,-1.66f},{25.83f,0}}),
        track({{20,0},{22,0},{24.06f,-.1f},{25.76f,0}}),
        track({{20,-5.52f},{21.55f,-5.68f},{22.52f,-5.79f},{23.84f,-5.84f},{24.66f,-3.19f},{25.82f,0}})};
    shot=mixp(shot,key,A(19.86f,21.66f));
    shot=mixp(shot,pageCenter(),A(25.99f,27.39f));
    target=mixp(target,shot,mix);
    wide=lerp(wide,track({{14.77f,19.95f},{15.62f,12.13f},{16.18f,11.24f},{16.76f,7.64f},{17.33f,3.35f},{18.11f,2.91f},{19.64f,4.41f},{20.57f,8.10f},{21.79f,16.84f},{22.68f,16.99f},{23.77f,16.73f},{24.67f,10.73f},{25.86f,3.74f},{27.34f,21.98f},{30.15f,21.19f}}),mix);
    k=lerp(k,track({{14.74f,1.57f},{15.58f,1.18f},{16.23f,.84f},{16.94f,.663f},{17.53f,.89f},{18.74f,1.597f},{21.61f,1.912f},{23.51f,1.91f},{24.72f,1.37f},{25.92f,1.42f},{27.63f,1.69f}}),mix);
    phi=lerp(phi,track({{14.75f,-.22f},{15.63f,-.087f},{16.08f,0},{16.78f,.013f},{17.58f,-.526f},{18.49f,-.269f},{19.76f,.372f},{20.81f,.202f},{21.71f,-.09f},{22.86f,.023f},{23.69f,.22f},{24.95f,-.119f},{25.71f,.214f},{26.15f,.128f},{27.35f,-.022f},{30.03f,.004f}}),mix);
    el=lerp(el,track({{14.72f,-.164f},{15.91f,.004f},{16.76f,-.005f},{17.57f,.097f},{18.61f,.122f},{19.77f,-.18f},{21.19f,.061f},{23.60f,.01f},{24.58f,-.139f},{25.79f,.045f},{26.49f,.236f},{27.74f,.035f},{30,0}}),mix);
    roll=lerp(roll,track({{14.76f,-.102f},{15.85f,.509f},{16.96f,-.371f},{17.58f,-.285f},{18.33f,-.038f},{19.64f,.072f},{20.54f,-.075f},{21.87f,.004f},{22.83f,.017f},{23.78f,.022f},{24.50f,-.071f},{24.91f,.012f},{25.9f,.101f},{26.62f,-.067f},{27.65f,.009f},{30,0}}),mix);
    iris=lerp(iris,track({{14.83f,.014f},{15.43f,.021f},{15.84f,.007f},{16.49f,.004f},{17.08f,.010f},{17.62f,.016f},{18.17f,.026f},{20.64f,.02f},{21.56f,.006f},{22.98f,.007f},{24.41f,.018f},{25.62f,.026f},{26.45f,.007f},{27.87f,.003f}}),mix);
}
void scene(float t){
    T=t;
    float cx=track({{0,-.16f},{1.93f,.1f},{2.85f,5.06f},{3.84f,6.85f},{5.89f,6.85f},{7.39f,6.4f},{8.28f,7.96f},{9.82f,6.52f},{11.87f,6.85f},{12.28f,6.42f},{12.94f,-.34f},{13.94f,-9.64f},{14.76f,-9.94f},{15.8f,-7.96f},{18.f,-7.f}});
    float cz=track({{0,-1.51f},{2.01f,-1.72f},{3.06f,-6.74f},{3.78f,-5.71f},{4.72f,-5.46f},{5.82f,-5.28f},{6.79f,-4.55f},{7.53f,-2.5f},{8.46f,-1.51f},{9.28f,-.26f},{9.88f,.75f},{10.74f,2.02f},{11.99f,2.19f},{12.78f,17.98f},{13.03f,18.17f},{13.94f,5.17f},{14.85f,5.04f},{15.78f,7.2f},{16.9f,7.5f}});
    float cy=track({{0,0},{2,0},{3.11f,-.39f},{4.42f,-.12f},{6.41f,-.05f},{8.00f,0},{13.18f,0},{14.23f,-.45f}});
    float wide=track({{0,30.04f},{1.95f,28.47f},{2.65f,20.52f},{3.19f,16.96f},{3.93f,16.54f},{4.73f,16.15f},{5.57f,15.81f},{6.84f,7.55f},{7.69f,12.43f},{8.47f,14.95f},{9.1f,17.72f},{10.58f,29.88f},{11.72f,29.68f},{12.23f,27.39f},{12.9f,12.5f},{13.95f,23.74f},{14.83f,23.95f},{15.64f,8.92f},{16.16f,4.13f}});
    float phi=track({{0,-.283f},{1.67f,.101f},{3.23f,.63f},{4.13f,-.028f},{5.1f,-.10f},{6.3f,.35f},{7.33f,.81f},{8.64f,-.76f},{9.81f,.43f},{11.48f,.029f},{12.22f,-.258f},{12.96f,.313f},{13.57f,.563f},{14.51f,-.104f},{15.49f,-.37f},{16.18f,0}});
    float el=track({{0,.066f},{1.9f,-.066f},{3.31f,-.21f},{4.96f,.138f},{6.44f,.502f},{7.35f,-.018f},{8.32f,-.145f},{10.49f,.138f},{11.57f,.055f},{12.13f,-.081f},{12.83f,.239f},{13.92f,.047f},{14.95f,-.191f},{16.1f,.0f}});
    float roll=track({{0,-.032f},{1.82f,.012f},{2.94f,-.147f},{4.58f,.04f},{5.89f,.079f},{6.95,.30},{8.37f,-.217f},{9.91f,.118f},{11.11f,.016f},{11.95f,0},{12.53f,-.242f},{12.98f,-.08f},{13.77f,.091f},{14.45f,-.004f},{15.58f,-.29f},{16.12f,-.161f}});
    float k=track({{0,1.72f},{2.0f,1.57f},{3.11f,1.04f},{4.42f,1.59f},{5.67f,1.61f},{7.08f,.91f},{8.18f,1.32f},{10.93f,1.68f},{12.02f,1.61f},{12.91f,1.17f},{14.26f,1.58f},{15.38f,1.27f},{16.17f,1.01f}});
    float iris=track({{0,.013f},{2.03f,.013f},{3.18f,.026f},{4.25f,.013f},{5.92f,.014f},{7.07f,.043f},{8.71f,.02f},{11.35f,.009f},{12.17f,.019f},{12.88f,.025f},{14.23f,.014f},{16.12f,.019f}});
    V target=V{cx,cy,cz};
    target=mixp(target,hero()-Z*.04f,A(14.67f,16.04f));
    finalMove(target,phi,el,roll,wide,k,iris);
    focusSpan=wide;
    camera(t,target,phi,el,roll,wide,k,iris,target,wide*1.81f,V{-1.31f+.17f*cosf(T),-1.29f,1.68f});
    F.paper=Q{0,0,0,0};F.logo=v4(hero());
    forest();hypertree();crossbar();stateful();landing();
}
