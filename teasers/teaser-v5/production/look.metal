#include <metal_stdlib>
using namespace metal;
constant float PI=3.14159265f;
constant float TAU=6.28318531f;
struct Frame { float4 cam,rt,up,fw,light,sc,lx,ly,misc,paper,logo,post,canvas,pointer,signals,accent; };
struct Vertex { float3 p,n; };
struct Obj { float4 x,y,z,p,data; };
struct Raster { float4 pos [[position]];float3 world,n,local;float4 params [[flat]];float4 attr [[flat]]; };
constexpr sampler rep(filter::linear,address::clamp_to_edge,mip_filter::linear,max_anisotropy(4));
constexpr sampler scomp(filter::linear,address::clamp_to_edge,compare_func::less_equal);
float S(float a,float b,float x){return smoothstep(a,b,x);}
float sq(float k){return k*k;}
float hump(float x,float s){return exp(-sq(x/s));}
float hash(float2 p){return fract(52.9829189f*fract(dot(float2(.06711056f,.00583715f),p)));}
float3 shadowCoord(float3 p,constant Frame&f){
    float3 d=(p-f.sc.xyz)/f.light.w;
    return float3(dot(d,f.lx.xyz)*2,dot(d,f.ly.xyz)*2,.5-dot(d,f.light.xyz)*.32);
}
float3 world(Vertex a,Obj o,thread float3& normal){
    if(o.p.w<0){
        float t=a.p.z*o.y.w,u=1.-t;
        float3 start=o.x.xyz,last=o.y.xyz,c=o.z.xyz,d=o.p.xyz;
        float3 p=start*(u*u*u)+3.*c*u*u*t+3.*d*t*t*u+last*t*t*t;
        float3 tangent=(c-start)*u*u+2.*(d-c)*t*u+(last-d)*t*t;
        if(length(tangent)<1.e-7)tangent=last-start;
        tangent=normalize(tangent);
        float3 av=normalize(last-start);
        float3 ref=abs(av.y)<.8?float3(0.,1.,0.):float3(0.,0.,1.);
        float3 s=cross(tangent,ref);
        if(length(s)<.001)s=cross(tangent,float3(1.,0.,0.));
        float3 side=normalize(s);
        normal=normalize(side*a.p.x+cross(tangent,side)*a.p.y);
        return p+normal*o.x.w;
    }
    normal=normalize(normalize(o.x.xyz)*a.n.x+normalize(o.y.xyz)*a.n.y+normalize(o.z.xyz)*a.n.z);
    return o.p.xyz+o.x.xyz*a.p.x+o.y.xyz*a.p.y+o.z.xyz*a.p.z;
}
vertex float4 shadowV(device Vertex*v[[buffer(0)]],device Obj*list[[buffer(1)]],constant Frame&f[[buffer(2)]],uint i[[vertex_id]],uint j[[instance_id]]){
    float3 n;
    return float4(shadowCoord(world(v[i],list[j],n),f),1);
}
vertex Raster sceneV(device Vertex*v[[buffer(0)]],device Obj*list[[buffer(1)]],constant Frame&f[[buffer(2)]],uint i[[vertex_id]],uint j[[instance_id]]){
    Raster q;Obj o=list[j];Vertex a=v[i];
    float3 n;
    q.world=world(a,o,n);q.n=n;q.local=a.p;q.params=o.data;
    q.attr=float4(o.p.w,o.z.w,o.y.w,o.x.w);
    float3 rel=q.world-f.cam.xyz;
    float d=dot(f.fw.xyz,rel);
    float2 xy=float2(dot(f.rt.xyz,rel),dot(f.up.xyz,rel))*f.rt.w;
    float2 aperture=f.post.xy*f.up.w*f.fw.w*.65;
    xy+=aperture*(1.-d/f.up.w);
    q.pos=float4(2.*(xy*float2(1.,f.canvas.x)+f.post.xy*d/f.canvas.yz),.999998*d-.034*f.up.w,d);
    return q;
}
float shadowAt(depth2d<float> shadowMap,float3 p,constant Frame& f){
    float3 q=shadowCoord(p,f);
    if(any(abs(q.xy)>.995)||q.z<.001||q.z>.999)return 1.;
    float2 uv=q.xy*float2(.5,-.5)+.5;
    float s=0.;
    float2 v=float2(4.4,2.6)/f.misc.y;
    for (int i=0;i<7;i++){
        s+=shadowMap.sample_compare(scomp,uv+v*sqrt((i+.31)/7.),q.z-.00012);
        v=float2(-.73737*v.x+.67549*v.y,-.67549*v.x-.73737*v.y);
    }
    return s/7.;
}
float glyph(texture2d<float> g,float num,float2 p){
    float2 uv=float2(fmod(num,4.),floor(.25*num))+.5+float2(1,-1)*clamp(p,-.489,.489);
    return step(max(abs(p.x),abs(p.y)),.487)*g.sample(rep,uv*.25).r;
}
float2 font(texture2d<float> atlas,float row,float2 p){
    float2 pos=float2(.5+p.x,(row+.5+8.*p.y)/32.);
    float2 a=atlas.sample(rep,pos).rg;
    return abs(p.x)<.50&&abs(p.y)<.062?a:float2(0.);
}
float3 env(float3 n){
    float3 v=float3(.045,.073,.067);
    float s=dot(n,normalize(float3(-.55,-.61,.64)));
    float r=dot(n,normalize(float3(.76,.33,-.29)));
    v+=float3(1.21,1.31,1.24)*S(.55,.99,s);
    v+=float3(3.3,3.4,3.3)*S(.90,.95,s);
    v+=float3(1.12,1.25,1.26)*hump(n.x+.43,.065)*S(.14,.62,n.z);
    v+=float3(1.13,1.54,1.46)*S(.64,.98,r);
    v+=float3(1.65,1.93,1.83)*hump(n.z+.52,.057)*S(.32,.69,n.x);
    v+=float3(1.48,1.52,1.43)*hump(n.z-.55,.06)*S(.35,.76,n.y);
    return v;
}

constant float3 milk=float3(.898,.867,.805);
float3 paperBase(){return pow(float3(243.,239.,231.)/255.,float3(2.2));}
float edgeBox(float2 v, float2 halfsize,float r){
    float2 q=abs(v)-halfsize+r;
    return length(max(q,0.))+min(max(q.x,q.y),0.)-r;
}
float sdTriangle(float2 p,float2 p0,float2 p1,float2 p2){
    float2 e0=p1-p0,e1=p2-p1,e2=p0-p2;
    float2 v0=p-p0,v1=p-p1,v2=p-p2;
    float2 pq0=v0-e0*saturate(dot(v0,e0)/dot(e0,e0));
    float2 pq1=v1-e1*saturate(dot(v1,e1)/dot(e1,e1));
    float2 pq2=v2-e2*saturate(dot(v2,e2)/dot(e2,e2));
    float sign0=sign(e0.x*e2.y-e0.y*e2.x);
    float2 d=min(min(float2(dot(pq0,pq0),sign0*(v0.x*e0.y-v0.y*e0.x)),
                     float2(dot(pq1,pq1),sign0*(v1.x*e1.y-v1.y*e1.x))),
                     float2(dot(pq2,pq2),sign0*(v2.x*e2.y-v2.y*e2.x)));
    return -sqrt(d.x)*sign(d.y);
}
float pointerSDF(float2 p){
    float a=sdTriangle(p,float2(.0,.0),float2(.022,.838),float2(.246,.556));
    float b=sdTriangle(p,float2(.0,.0),float2(.242,.59),float2(.668,.575));
    float c=edgeBox(float2(dot(p,float2(.918,-.397)),dot(p,float2(.397,.918)))-float2(0,.804),float2(.075,.28),.018);
    return min(min(a,b),c);
}
float3 cursor(float3 c,float2 css,constant Frame&f){
    float4 p=f.pointer;
    if(p.w<.000001)return c;
    float2 at=(css-p.xy)/p.z;
    float elapsed=f.signals.x;
    if(elapsed>=0.&&elapsed<.42){
        float d=length(at);
        float r=mix(.17,1.99,1.-sq(1.-elapsed/.42));
        float v=hump(d-r,.052)*.6+.13*(1.-S(0.,.22,d-r));
        c=mix(c,float3(.014,.265,.184),v*(1.-S(.017,.42,elapsed))*p.w);
    }
    float h=pointerSDF(at),ao=pointerSDF(at-float2(.035,.113));
    float width=clamp(fwidth(h)*.444,.003,.154);
    c*=1.-.37*(1.-S(-.10,.19,ao))*p.w;
    c=mix(c,float3(.996,.99,.964),p.w*(1.-S(.055-width,.060+width,h)));
    return mix(c,float3(.003,.012,.009),p.w*(1.-S(-.006-width,width,h)));
}
float3 cyclo(float3 p,float3 rd,constant Frame&f,bool floor){
    float2 s=float2(p.x-640.,-p.z-450.)*.00054;
    float3 mint=float3(.445,.555,.497),warm=float3(.94,.885,.78),slate=float3(.117,.206,.177);
    float wo=s.x*.287+s.y*.47;
    float t=f.cam.w;
    float3 light=mix(mint,warm,S(.44,-.46,-.4*s.x+.52*s.y));
    float l=s.x-.47*s.y+.19;
    light=mix(light,slate,.56*S(-.23,1.15,l));
    light+=float3(.22,.25,.23)*(hump(l-.211,.18)+.40*hump(l+.58,.063))*(.51+.35*sin(t*.67));
    light*=.87+.17*clamp(-s.y,-1.,1.);
    if(floor){
        float y=-p.y;
        float dist=edgeBox(float2(p.x-640.,y-431.),float2(657,438),32.);
        float edge=max(0.,dist);
        float3 base=mix(float3(.29,.361,.327),float3(.80,.799,.695),S(-1200.,890.,y-.42*(p.x-640.)));
        float ao=(1.-.78*exp(-edge/32.))*(1.-.37*exp(-edge/137.));
        base*=ao;
        base+=float3(.14,.15,.134)*hump(s.x+.47*s.y-.18,.24);
        light=mix(light,base,S(-2040.,-530.,y));
    }
    return light;
}
float3 aluminum(float3 p,float3 n,float3 v,float3 l,float shadow,float fine){
    float3 r=reflect(-v,n);
    float nv=saturate(dot(n,v));
    float f=pow(1.-nv,3.);
    float edge=.51*hump(r.x+.56,.126)+.379*hump(r.x+.278,.041)+.26*hump(r.x-.27,.24);
    float3 base=mix(float3(.18,.199,.189),float3(.56,.574,.541),saturate(.40+dot(n,l)*.65));
    float3 col=base*(.62+.36*shadow);
    col*=.92+.127*sin(p.x*.0052+2.+r.z*1.54);
    col+=float3(.64,.67,.633)*edge*(.17+.83*f);
    col+=.151*f;
    col+=fine*.018;
    return col;
}
float3 desktop(texture2d<float> home,texture2d<float> home2,float2 xy,constant Frame& f){
    float2 uv=xy/float2(1280.,832.);
    float t=f.cam.w;
    float a=f.paper.x,mode=f.paper.y;
    float ease=S(0.,1.,a);
    float2 start=uv,finish=uv;
    if(mode==1.){
        if(t<3.5&&uv.y>.602)ease=S(.0,.19,a);
        else ease=S(.08,.92,a*1.79-.79*(1.-uv.y));
    }
    if(mode==2.){
        float x= t<9.?(.62*uv.x+.38*uv.y):t<16.?(1.-uv.x)*.78+uv.y*.22:t<26.?(.25*(1.-uv.x)+.75*(1.-uv.y)):uv.y;
        float d=a*1.185-.185-x+.071*sin(6.283*uv.x)*sin(3.1416*uv.y);
        ease=S(-.176,-.006,d);
        if(uv.y<.088)ease=S(0.,1.,a);
        else {start.y-=.025*ease;finish.y+=.032*(1.-ease);}
    }
    if(mode==3.)finish.y+=.022*(1.-ease);
    float3 a1=home.sample(rep,start,bias(-.34)).rgb;
    float3 a2=home2.sample(rep,finish,bias(-.34)).rgb;
    float3 col=mix(a1,a2,ease);
    col=pow(max(0.,col-.063*max(0.,float3(.953,.937,.906)-col)),float3(2.2));
    if(f.signals.z>0.){
        float dist=edgeBox(xy-f.accent.xy-float2(9.,14.)*f.signals.z,f.logo.zw*.5,11.);
        col*=1.-f.signals.z*(.215*hump(max(0.,dist),31.)+.075*hump(max(0.,dist),69.)+(f.signals.w==1.?.206:.015));
    }
    if(f.signals.z<.026||f.pointer.y<75.||abs(f.pointer.x-f.logo.x)>.5*f.logo.z||abs(f.pointer.y-f.logo.y)>.5*f.logo.w)
        col=cursor(col,xy,f);
    float paper=f.paper.z;
    if(f.accent.z>0.){
        float glow=1.-S(.42,1.,length(xy-f.accent.xy)/f.accent.z);
        paper=max(paper,f.accent.w*glow);
    }
    col=mix(col,paperBase(),paper);
    return col;
}

fragment float4 paint(Raster q[[stage_in]],constant Frame& f[[buffer(0)]],depth2d<float> shadows[[texture(0)]],
  texture2d<float> num[[texture(1)]],texture2d<float> home[[texture(2)]],texture2d<float> home2[[texture(3)]],texture2d<float> atlas[[texture(4)]],texture2d<float> stamp0[[texture(5)]],texture2d<float> stamp1[[texture(6)]]){
    float t=f.cam.w;
    float3 n=normalize(q.n),view=normalize(f.cam.xyz-q.world),l=f.light.xyz;
    float dz=dot(q.world-f.cam.xyz,f.fw.xyz);
    float blur=clamp(f.fw.w*(1.-f.up.w/dz)*f.misc.x,-88.,88.);
    int mode=int(round(q.attr.x));
    float2 p=q.local.xy;
    float strength=q.params.x;
    if(mode==30){
        float2 delta=float2(p.x,-p.y)*f.logo.zw*.5;
        float2 css=f.logo.xy+delta;
        float dist=edgeBox(delta,f.logo.zw*.5,f.signals.w==1.?11.:7.);
        if(dist>0.)discard_fragment();
        float cover=fract(hash(floor(q.pos.xy))+(f.misc.z+.50)/f.misc.w);
        if(q.params.w<=cover)discard_fragment();
        float2 uv=css/float2(1280.,832.);
        float3 img=mix(stamp0.sample(rep,uv,bias(-.29)).rgb,stamp1.sample(rep,uv,bias(-.29)).rgb,f.accent.z);
        float3 base=pow(max(0.,img-.051*max(0.,float3(.953,.937,.906)-img)),float3(2.2));
        base=cursor(base,css,f);
        base+=float3(.049,.061,.053)*hump(dist+.78,.63);
        return float4(base,blur*.48);
    }
    if(mode>=20){
        if(q.params.w<1.){
            float cover=fract(hash(floor(q.pos.xy))+(f.misc.z+.50)/f.misc.w);
            if(q.params.w<=cover)discard_fragment();
        }
        float plain=S(.515,.996,f.paper.z);
        if(plain>=.999)return float4(paperBase(),0.);
        if(mode==20||mode==27)return float4(mix(cyclo(q.world,view,f,mode==27),paperBase(),plain),0.);
        float3 r=reflect(-view,n);
        float grain=hash(floor(q.pos.xy)+f.misc.z*.313)-.5;
        float sh=shadowAt(shadows,q.world,f);
        float nv=saturate(dot(n,view));
        float3 col=aluminum(q.world,n,view,l,sh,grain);
        if(mode==22){
            col=float3(.0045,.006,.0058)+float3(.024,.03,.026)*hump(r.x-.22,.324);
            col+=.037*hump(r.x+.66,.145)+.012*hump(r.z-.33,.26);
        }
        if(mode==23){
            float radius=length(p);
            col=float3(.002,.0029,.003);
            col+=float3(.022,.061,.087)*hump(radius-.67,.125);
            col+=float3(.137,.19,.252)*hump(length(p-float2(-.106,.196)),.15);
            col+=.085*hump(radius-.90,.05);
        }
        if(mode==24){
            float2 world=q.world.xy;
            float diff=(world.x-640.)/1320.;
            float d0=abs(world.x-640.);
            col*=.51+.37*S(0.,350.,-world.y);
            if(d0>591.&&d0<631.&&-world.y>72.&&-world.y<467.){
                float d=length(fract(world*.26)-.5);
                col*=.41+.59*S(.18,.39,d);
            }
            col+=.178*hump(diff-.36,.175);
        }
        if(mode==25)col=float3(.026,.031,.03)*(.25+.75*sh);
        if(mode==26){
            float hi=S(.86,.98,q.local.z);
            float gloss=.245*hump(r.x-.62,.18)+.39*hump(r.y+.42,.36);
            col=float3(.012,.015,.014)*(.62+.51*hi+.31*nv+.26*sh);
            col+=.044*gloss+.078*hump(q.local.z-.969,.023)+.007*grain;
            float k=q.params.y;
            float2 st=float2(fmod(k,8.)*256.+128.,floor(k/8.)*202.+102.);
            float2 rel=float2(p.x,-p.y)*float2(121.*q.params.z,93.);
            float letters=num.sample(rep,(st+rel)/2048.).r;
            col=mix(col,float3(.636,.658,.613),hi*letters*(1.-S(114.,122.,abs(rel.x)))*(1.-S(82.,94.,abs(rel.y))));
        }
        return float4(mix(col,paperBase(),plain),blur);
    }
    if(mode==6){
        float2 xy=float2(.5+.5*p.x,.5-.5*p.y)*float2(1280.,832.);
        if(edgeBox(xy-float2(640.,416.),float2(640.,416.),13.6)>0.)discard_fragment();
        float3 col=desktop(home,home2,xy,f);
        float glare=.021*hump(view.x+.50*view.z-.54+.055*sin(f.cam.w*.69),.10)+.014*hump(view.x-.26,.057);
        col+=glare*(1.-col);
        if(f.paper.w>0.){
            float sh=shadowAt(shadows,q.world,f);
            col*=1.-f.paper.w*.144*(1.-sh);
        }
        return float4(col,blur);
    }
    float cover=fract(hash(floor(q.pos.xy))+(f.misc.z+.50)/f.misc.w);
    if(q.params.w<=cover)discard_fragment();
    bool line=mode<0;
    if(line){
        float loc=q.local.z*q.attr.z;
        if(mode==-2&&fract(loc*6.+.16)>.661)discard_fragment();
        if(mode==-3&&fract(loc*4.+.16)>.590)discard_fragment();
    }
    float3 rd=reflect(-view,n);
    float nv=saturate(dot(n,view));
    float nl=dot(n,l);
    float shadow=shadowAt(shadows,q.world,f);
    float3 glass=env(rd);
    float3 jade=float3(.001,.072,.057);
    float3 porcelain=float3(.774,.879,.831);
    float3 base=mix(porcelain,jade,1.-pow(1.-saturate(strength),1.66));
    float3 light=float3(.39,.46,.46)+(.41+.55*shadow)*saturate(.17+nl*.85);
    float3 c=base*light*(.77+.23*nv);
    float edge=pow(1.-nv,3.);
    float Fres=.054+.53*edge;
    float glancing=pow(saturate(dot(rd,l)),121.);
    c+=glass*Fres*(line?.62:1.)+glancing*.47;
    float rim=saturate(dot(n,normalize(float3(.69,.42,-.51))));
    if(mode==0||mode==1){
        float3 tint=mix(float3(.33,.59,.50),float3(.01,.27,.219),strength);
        c+=tint*pow(rim,3.)*.654;
        c+=edge*float3(.041,.094,.086);
        float rd2=dot(rd,normalize(float3(.69,.44,.42)));
        float sel=1.45*pow(saturate(rd2),46.)+.63*hump(n.z+.26*n.x-.718,.031)*S(.09,.92,-n.x);
        float gl=hump(nv-.49,.058)*saturate(n.x+1.)*saturate(.31-n.z);
        c+=(float3(.94,1.,.977)*sel+float3(.28,.89,.61)*gl*.59);
        c*=.84+.22*saturate(n.z*1.4+.42);
        c+=float3(.16,.31,.29)*hump(nv-.28,.073)*saturate(.52-.56*n.z)*strength;
        c+=float3(.13,.22,.198)*hump(nv-.89,.044)*pow(rim,2.);
    }
    if(line){
        c=mix(c,jade,.24*strength);
        c+=pow(rim,4.)*float3(.012,.065,.061);
        c*=.68+.29*shadow;
    }
    float face=S(.87,.98,q.local.z);
    if(mode==3||mode==4||mode==5){
        float magn=mode==3?.298:mode==4?.289:.234;
        float ratio=mode==3?.302:mode==4?.366:.455;
        float id=mode==3?17.:mode==4?18.:19.;
        float a=font(atlas,id,float2(p.x,-p.y*ratio)*magn).x;
        float opacity=mode==4?q.params.y:1.;
        if(mode==4)a=mix(glyph(num,10.,p*float2(1.55,.565)),a,opacity);
        float3 enamel=mix(float3(.006,.098,.079),float3(.002,.044,.041),S(-.88,.85,-p.y));
        c=mix(c,enamel,face*.69);
        c=mix(c,float3(.97,.988,.954),a*face);
    }
    if(mode==7||mode==12||mode==13){
        float rr=length(p);
        float inlay=font(atlas,10.,float2(p.x,-p.y)*.118).x;
        float engraving=saturate(hump(rr-.742,.009)+.52*hump(rr-.802,.003));
        float shine=saturate(.48+.63*dot(normalize(p+.000001),float2(-.7,.7)));
        float3 jadeDisc=mix(float3(.002,.05,.046),float3(.006,.174,.134),S(-.82,.87,p.y-.42*p.x));
        jadeDisc+=float3(.044,.069,.047)*hump(dot(p,float2(.38,.93))-.7,.17);
        c=mix(c,jadeDisc,face*.71);
        c=mix(c,mix(float3(.36,.72,.57),float3(.99,1.,.922),shine),face*engraving*.76);
        if(mode==7){
            c=mix(c,float3(.935,.968,.909),face*inlay);
        }
    }
    if(mode==12){
        float press=S(5.08,5.30,t);
        float first=font(atlas,19.,float2(p.x,-p.y)*.186).x;
        float label=font(atlas,18.,float2(p.x,-p.y)*.184).x;
        float ink=first*(1.-S(4.89,5.06,t))+label*press;
        float opacity=S(3.45,3.89,t)*(1.-S(5.55,5.94,t));
        c=mix(c,float3(.951,.974,.915),ink*face*opacity);
    }
    if(mode==8||mode==9){
        float angle=dot(p,float2(2.27,-1.20));
        float aa=clamp(fwidth(angle)*.39,.010,.37);
        float stripe=1.-S(.218-aa,.218+aa,abs(fract(angle)-.5));
        if(mode==8){
            c=mix(c,float3(.002,.043,.033),face*.87);
            c=mix(c,float3(.96,.99,.909),stripe*face*.962);
        }else if(strength<.075)c=mix(c,milk,.32);
    }
    if(mode==11){
        float az=atan2(q.local.y,q.local.x);
        float grad=.92+.088*cos(az*16.);
        c*=grad;
        c=mix(c,milk,.11*(1.-strength));
    }
    if(mode==10)c=mix(c,jade,.3*strength);
    c+=q.params.z*float3(.08,.414,.29);
    float fog=.44*S(.144,.88,(dz-f.up.w)/f.up.w);
    if(t>15.5&&t<18.)fog*=1.-.91*S(15.56,16.26,t)*(1.-S(17.30,17.98,t));
    c=mix(c,milk,fog);
    return float4(clamp(c,0.,1.),blur);
}

kernel void blur(texture2d<float,access::sample> input[[texture(0)]],texture2d<float,access::read_write> output[[texture(1)]],
  constant Frame&f[[buffer(0)]],uint2 i[[thread_position_in_grid]]){
    constexpr sampler sm(filter::linear,address::clamp_to_edge);
    float w=f.misc.x;
    float2 uv=(float2(i)+.5)/f.canvas.yz;
    float4 raw=input.sample(sm,uv);
    float3 c=raw.rgb;
    float radius=min(w*.022,abs(raw.a)*.56);
    // A tilted focus plane for close-ups on the actual desktop. Keep
    // keyboard-wide shots sharp and ease the far edges out on the macros.
    float t=f.cam.w;
    float coc=0.;
    if(t<.78){
        coc=.006*(1.-S(.27,.72,t))*max(.60*S(.936,.994,uv.y),S(.902,1.,uv.x));
    }else if(t>1.8&&t<3.54){
        float drift=S(2.81,3.27,t);
        float on=S(1.81,2.24,t)*(1.-S(3.28,3.54,t));
        coc=on*max(.01*drift*S(.095,.495,.5-uv.x),.0091*S(.887,.996,uv.y));
    }else if(t>6.26&&t<6.97){
        float a=length((uv-float2(.51,.383))*float2(.89,.54));
        coc=.010*S(6.26,6.64,t)*(1.-S(6.66,6.97,t))*S(.143,.469,a);
    }else if(t>7.22&&t<8.26){
        float a=length((uv-float2(.26,.72))*float2(.52,.673));
        float fall=max(.53*S(.245,.489,a),S(.812,1.,uv.x));
        coc=.0112*S(7.22,7.94,t)*(1.-S(8.,8.26,t))*fall;
    }else if(t>12.18&&t<13.83){
        float q=abs(uv.x-.50);
        coc=.0105*S(12.18,12.73,t)*(1.-S(13.45,13.83,t))*S(.35,.498,q);
    }else if(t>13.86&&t<14.73){
        coc=.0094*S(13.86,14.23,t)*(1.-S(14.32,14.73,t))*S(.707,.994,uv.x);
    }else if(t>22.56&&t<24.03){
        coc=.0068*S(22.56,23.16,t)*(1.-S(23.6,24.03,t))*(1.-S(0.,.278,uv.x));
    }else if(t>25.55&&t<26.838){
        float v=abs(uv.y-.502);
        float edge=max(S(.129,.357,v),.30*S(.341,.498,abs(uv.x-.5)));
        coc=.0142*S(25.55,26.01,t)*(1.-S(26.35,26.838,t))*edge;
    }else if(t>26.84&&t<27.8){
        float a=max(S(.607,.94,uv.x),S(.4,.84,uv.y));
        coc=.0105*S(26.84,27.098,t)*(1.-S(27.154,27.68,t))*a;
    }
    radius=max(radius,w*coc);
    float angle=TAU*hash(float2(i)+f.misc.z*56.12);
    float2 v=float2(cos(angle),sin(angle));
    if(radius>.48){
        float sum=1.;
        for(int j=0;j<18;j++){
            float4 z=input.sample(sm,uv+v*sqrt((j+.7)/18.)*(radius/f.canvas.yz));
            float weight=(z.a<-.4&&raw.a>0)?.36:.95;
            c+=z.rgb*weight;
            sum+=weight;
            v=float2(-.737369*v.x+.67549*v.y,-.67549*v.x-.737369*v.y);
        }
        c/=sum;
    }
    c=(f.misc.z>0.?output.read(i).rgb:float3(0))+c/f.misc.w;
    output.write(float4(c,1),i);
}
float2 textMask(texture2d<float> atlas,float2 p,float id,float height,float w,float vis,float scale){
    float2 d=(p-float2(.5,height+.027*sq(1.-vis)))/w;
    float2 uv=float2(.5+d.x,(id+.5+8.*d.y)/32.);
    constexpr sampler ss(filter::linear,address::clamp_to_edge,mip_filter::linear);
    float2 a=atlas.sample(ss,uv,level(max(0.f,log2(2048./(w*scale))))).rg;
    return abs(d.x)<.5&&abs(d.y)<.0622?a*vis:float2(0.);
}
kernel void finish(texture2d<float,access::sample> input[[texture(0)]],texture2d<float,access::write> output[[texture(1)]],
  texture2d<float,access::sample> type[[texture(2)]],constant Frame&f[[buffer(0)]],uint2 i[[thread_position_in_grid]]){
    constexpr sampler sm(filter::linear,address::clamp_to_edge);
    float2 p=(float2(i)+.5)/f.canvas.yz;
    float t=f.post.z;
    float3 c=input.sample(sm,p).rgb;
    float2 s=float2(p.x,(p.y-.5)/f.canvas.x+.5);
    float r=length((p-.5)*float2(1.,.91));
    float shade=1.009-.118*r*r;
    float sweep=.011*sin(4.*p.x-2.2*p.y+.54*t);
    float tunnel=S(15.72,16.27,t)*(1.-S(17.19,17.93,t));
    c*=mix(float3(1),float3(.68,.866,.835)+.191*(1.-S(.08,.645,r)),tunnel);
    c=pow(max(c*(shade+sweep),0.),float3(1./2.2));
    float2 ink=float2(0.);
    float w=f.canvas.y,asp=f.canvas.x,wide=S(1.34,1.774,asp);
    float bloom=S(3.59,3.84,t)*(1.-S(5.27,5.68,t));
    if(bloom>0.){
        float2 titleS=s-float2(0.,.313/asp),subS=s-float2(0.,.414/asp);
        ink+=textMask(type,titleS,2.,.5,.733-wide*.123,bloom,w);
        ink+=textMask(type,subS,3.,.5,.778-wide*.052,bloom,w);
    }
    float layer=S(9.04,9.30,t)*(1.-S(11.25,11.48,t));
    if(layer>0.){
        float2 q=s-float2(.229,0.);
        float c1=layer*(1.-S(9.98,10.21,t)),c2=layer*S(10.18,10.45,t);
        float ws=.659-.045*wide;
        ink+=textMask(type,q,6.,.392,.648-wide*.019,layer,w).yx;
        ink+=textMask(type,q,7.,.508,ws,c1,w);
        ink+=textMask(type,q,8.,.562,ws,c1,w);
        ink+=textMask(type,q,9.,.495,ws,c2,w);
        ink+=textMask(type,q,13.,.552,ws,c2,w);
        ink+=textMask(type,q,14.,.61,ws,c2,w);
    }
    float stripes=S(17.48,17.94,t)*(1.-S(19.50,19.93,t));
    if(stripes>0.){
        float plate=S(.573,.765,p.y)*S(.01,.52,stripes);
        c=mix(c,float3(.956,.938,.904),plate);
        ink+=textMask(type,s-float2(0.,.302/asp),11.,.5,.766-wide*.16,stripes,w);
        ink+=textMask(type,s-float2(0.,.411/asp),12.,.5,.781-wide*.06,stripes,w);
    }
    float leaf=S(14.22,14.60,t)*(1.-S(15.46,15.88,t));
    float tips=S(22.13,22.64,t)*(1.-S(24.52,24.91,t));
    float note=max(leaf,tips);
    if(note>0.){
        c=mix(c,float3(.956,.938,.904),S(.596,.786,p.y)*S(.0,.75,note));
        ink+=textMask(type,s-float2(0.,.308/asp),leaf>0.?27.:15.,.5,.684-wide*.134,note,w);
        ink+=textMask(type,s-float2(0.,.410/asp),leaf>0.?30.:16.,.5,.754-wide*.07,note,w);
    }
    float brand=S(28.76,29.43,t);
    if(brand>0.){
        ink+=textMask(type,s+float2(0.,.403/asp),0.,.5,.679-.153*wide,brand,w);
    }
    c=mix(c,float3(.043,.109,.095),ink.x);
    c=mix(c,float3(.036,.339,.283),ink.y);

    c+=.0078*(hash(float2(i)+f.post.w*5.23)+hash(float2(i.yx)+.123*f.post.w)-1);
    output.write(float4(c,1.),i);
}
