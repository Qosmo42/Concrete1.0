#include <metal_stdlib>
using namespace metal;
constant float PI=3.14159265f;
constant float TAU=6.28318531f;
struct Frame { float4 cam,rt,up,fw,light,sc,lx,ly,misc,paper,logo,post; };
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
    q.pos=float4(2.*(xy+f.post.xy*d/f.misc.x),.999998*d-.029,d);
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
constant float3 milk=float3(.919,.904,.859);
fragment float4 paint(Raster q[[stage_in]],constant Frame& f[[buffer(0)]],depth2d<float> shadows[[texture(0)]],
  texture2d<float> num[[texture(1)]],texture2d<float> home[[texture(2)]],texture2d<float> home2[[texture(3)]],texture2d<float> atlas[[texture(4)]]){
    float t=f.cam.w;
    float3 n=normalize(q.n),view=normalize(f.cam.xyz-q.world),l=f.light.xyz;
    float dz=dot(q.world-f.cam.xyz,f.fw.xyz);
    float blur=clamp(f.fw.w*(1.-f.up.w/dz)*f.misc.x,-88.,88.);
    int mode=int(round(q.attr.x));
    float2 p=q.local.xy;
    float strength=q.params.x;
    if(mode==6){
        // Responsive landing page captured on the real site in temporary square CSS.
        float2 uv=float2(p.x,-p.y)*.619+.5;
        float2 css=uv*640.;
        float2 v=abs(css-320.)-296.;
        float boundary=length(max(v,0.))+min(max(v.x,v.y),0.)-24.;
        float appear=S(25.50,26.24,t-.00022*distance(float2(57.5,41.),css));
        float3 base=milk*(1.-.282*hump(max(boundary+2.,0.),25.)*saturate(.08+uv.y*1.16));
        float3 col=home2.sample(rep,uv).rgb;
        float3 opt=home.sample(rep,uv).rgb;
        float change=S(28.17,28.49,t-.00065*max(0.,506.-css.y));
        float control=distance(css,float2(378.5,525.08));
        col=mix(col,opt,change);
        if(css.y>9. && css.y<71. && css.x>86.){
            // The masthead resolves only after the inlay becomes the site icon.
            float letters=S(26.11,26.46,t-.00039*max(css.x-89.,0.));
            col=mix(float3(243.,239.,231.)/255.,col,letters);
        }
        col=mix(col,float3(.152,.38,.34),.38*hump(control-(t-28.13)*105.,1.97)*S(28.12,28.19,t)*(1.-S(28.28,28.61,t)));
        col=pow(col,float3(2.2));
        float3 page=mix(base,col,1.-S(-.97,.33,boundary));
        page*=1.-.08*hump(boundary,1.);
        return float4(mix(milk,page,appear),blur);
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
    if(mode==7||mode==12){
        float rr=length(p);
        float inlay=glyph(num,10.,p*.68);
        float engraving=saturate(hump(rr-.742,.009)+.52*hump(rr-.802,.003));
        float shine=saturate(.48+.63*dot(normalize(p+.000001),float2(-.7,.7)));
        float3 jadeDisc=mix(float3(.002,.05,.046),float3(.006,.174,.134),S(-.82,.87,p.y-.42*p.x));
        jadeDisc+=float3(.044,.069,.047)*hump(dot(p,float2(.38,.93))-.7,.17);
        c=mix(c,jadeDisc,face*.71);
        c=mix(c,mix(float3(.36,.72,.57),float3(.99,1.,.922),shine),face*engraving*.76);
        if(mode==7){
            float wash=S(-.11,.11,q.params.y*2.8-1.4+.841*p.y-.457*p.x);
            c=mix(c,float3(.922,.966,.882),face*inlay);
            if(wash>0.){
                float2 bias=float2(p.x,-p.y)*31.96;
                float3 printed=pow(home2.sample(rep,(float2(57.5,41.)+bias)/640.).rgb,float3(2.2));
                float3 paper=mix(milk,pow(float3(243.,239.,231.)/255.,float3(2.2)),S(25.50,26.24,t-.00022*length(bias)));
                float3 match=printed+(paper-pow(float3(243.,239.,231.)/255.,float3(2.2)));
                c=mix(c,match,wash);
            }
        }
    }
    if(mode==12){
        float rr=length(p);
        float press=S(6.17,6.33,t);
        float first=font(atlas,19.,float2(p.x,-p.y)*.186).x;
        float label=font(atlas,18.,float2(p.x,-p.y)*.343).x;
        float ink=first*(1.-S(5.88,6.05,t))+label*press;
        float opacity=S(3.17,3.75,t)*(1.-S(6.79,7.12,t));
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
    float2 uv=(float2(i)+.5)/w;
    float4 raw=input.sample(sm,uv);
    float3 c=raw.rgb;
    float radius=min(w*.022,abs(raw.a)*.56);
    float angle=TAU*hash(float2(i)+f.misc.z*56.12);
    float2 v=float2(cos(angle),sin(angle));
    if(radius>.48){
        float sum=1.;
        for(int j=0;j<18;j++){
            float4 z=input.sample(sm,uv+v*sqrt((j+.7)/18.)*(radius/w));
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
    float2 p=(float2(i)+.5)/f.misc.x;
    float t=f.post.z;
    float3 c=input.sample(sm,p).rgb;
    float r=length(p-.5);
    // At rest the important information stays clear of the player controls.
    float opening=1.-S(2.13,2.52,t);
    float sf=S(13.29,13.75,t)*(1.-S(15.67,16.01,t));
    float fork=S(2.43,2.94,t)*(1.-S(4.62,4.91,t));
    float ten=S(4.87,5.21,t)*(1.-S(6.93,7.26,t));
    float tower=S(7.29,7.65,t)*(1.-S(12.02,12.38,t));
    float signedVal=S(17.46,17.88,t)*(1.-S(20.16,20.49,t));
    float chain=S(20.45,20.76,t)*(1.-S(22.29,22.57,t));
    float combine=S(22.55,22.92,t)*(1.-S(25.28,25.62,t));
    float mask=max(max(max(sf,tower),max(fork,ten)),max(max(signedVal,chain),combine));
    mask=max(mask,max(S(4.32,4.56,t)*(1.-S(5.25,5.52,t)),
              S(19.94,20.12,t)*(1.-S(22.91,23.11,t))));
    float3 white=milk;
    c=mix(c,white,S(.0,.39,opening)*S(.617,.673,p.y));
    c=mix(c,white,S(.01,.206,mask)*S(.643,.744,p.y));
    float rim=1.-.116*r*r+.031*(1.-S(.12,.71,r));
    float sweep=.019*sin(4.*p.x-2.2*p.y+.54*t);
    float caustic=.026*hump(p.y-.55*p.x+.24-.74*sin(t*.684),.29);
    float tunnel=S(15.78,16.32,t)*(1.-S(17.23,17.97,t));
    float3 grade=float3(rim+sweep+caustic);
    grade*=mix(float3(1),float3(.72,.889,.835)+.185*(1.-S(.07,.681,r)),tunnel);
    c*=mix(grade,float3(1),.65*S(25.9,26.9,t));
    c=pow(max(c,0.),float3(1./2.2));
    float2 heading=0.,sub=0.;
    float w=f.misc.x;
    if(opening>0.){
        heading+=textMask(type,p,0.,.786,.897,opening,w);
        heading+=textMask(type,p,1.,.889,.831,opening,w);
        float2 a=textMask(type,p+float2(.25,0),20.,.68,.506,opening,w);
        float2 b=textMask(type,p-float2(.25,0),21.,.68,.506,opening,w);
        float pick=S(1.39,2.04,t);
        c=mix(c,float3(.076,.154,.145),a.x);
        c=mix(c,mix(float3(.076,.154,.145),float3(.025,.408,.317),pick),b.x);
        c=mix(c,float3(.038,.388,.308),pick*opening*(1.-S(.0014,.0035,abs(p.y-.718)))*(1.-S(.112,.115,abs(p.x-.75))));
    }
    if(fork>0){
        heading+=textMask(type,p,2.,.8,.939,fork,w);
        sub+=textMask(type,p,3.,.896,.907,fork,w);
    }
    if(ten>0){
        heading+=textMask(type,p,4.,.8,.903,ten,w);
        sub+=textMask(type,p,5.,.896,.912,ten,w);
    }
    if(tower>0){
        heading+=textMask(type,p,6.,.8,.925,tower,w);
        sub+=textMask(type,p,7.,.896,.917,tower*(1.-S(9.43,9.72,t)),w);
        sub+=textMask(type,p,8.,.896,.943,tower*S(9.70,9.98,t),w);
    }
    if(sf>0){
        heading+=textMask(type,p,9.,.8,.939,sf,w);
        sub+=textMask(type,p,10.,.896,.904,sf,w);
    }
    if(signedVal>0){
        heading+=textMask(type,p,11.,.8,.94,signedVal,w);
        sub+=textMask(type,p,12.,.896,.926,signedVal,w);
    }
    if(chain>0){
        heading+=textMask(type,p,13.,.8,.928,chain,w);
        sub+=textMask(type,p,14.,.896,.897,chain,w);
    }
    if(combine>0){
        heading+=textMask(type,p,15.,.8,.888,combine,w);
        sub+=textMask(type,p,16.,.896,.928,combine,w);
    }
    c=mix(c,float3(.045,.115,.107),heading.r);
    c=mix(c,float3(.054,.345,.292),heading.g);
    c=mix(c,float3(.082,.169,.151),sub.r);
    c+=.0098*(hash(float2(i)+f.post.w*5.23)+hash(float2(i.yx)+.123*f.post.w)-1);
    output.write(float4(c,1.),i);
}
