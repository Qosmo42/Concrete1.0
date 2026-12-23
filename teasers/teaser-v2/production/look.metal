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
        float t=a.p.z*o.y.w;
        float3 ab=o.y.xyz-o.x.xyz;
        float3 p=o.x.xyz+ab*float3(t*t*(3.-2.*t),t*t*(3.-2.*t),t);
        float3 tangent=normalize(ab*float3(6.*t*(1.-t),6.*t*(1.-t),1.));
        float3 side=normalize(cross(tangent,abs(tangent.y)<.96?float3(0.,1.,0.):float3(1.,0.,0.)));
        normal=normalize(side*a.p.x+cross(tangent,side)*a.p.y);
        float width=o.x.w*mix(1.,o.z.y,t);
        if(o.z.x==1.)width*=.81;
        if(o.z.x==2.)width*=.95-.38*cos(9.425*t);
        return p+normal*width;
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
    q.attr=float4(o.p.w,o.z.x,o.y.w,o.x.w);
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
    float2 pos=float2(.5+p.x,(row+.5+8.*p.y)/16.);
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
        float2 uv=float2(p.x,-p.y)*float2(730./1200.,515./800.)+.5;
        float3 site=home.sample(rep,uv).rgb;
        float3 expand=home2.sample(rep,uv).rgb;
        site=mix(site,expand,S(18.18,18.57,t));
        float2 css=uv*float2(1200,800);
        float dist=length(css-float2(850.,236.));
        float left=(1-S(808.,890.,css.x))*S(156.,190.,css.y)*(1.-S(437.,476.,css.y))*S(589.,632.,css.x);
        float progress=S(16.80,17.40,t+min(.44,dist*.00096)-.27*left);
        float edge=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
        float2 v=css-float2(600,400);
        float2 r=abs(v)-float2(578,378);
        float radius=length(max(r,0.))+min(max(r.x,r.y),0.)-22.;
        float elevation=S(16.46,17.59,t);
        float3 bottom=milk*(1.-.22*elevation*hump(max(radius+3.,0.),36.)*S(-.78,1.,v.y*.0017+.52));
        float3 color=mix(bottom,pow(site,float3(2.2)),progress*(1.-S(-2.,1.,radius)));
        color*=1.-.079*elevation*hump(radius,1.57);
        return float4(color,blur);
    }
    bool line=mode<0;
    if(line){
        float loc=q.local.z*q.attr.z;
        if(q.attr.y==1.&&fract(loc*8.)>.63)discard_fragment();
        if(q.attr.y==3.&&fract(loc*5.)>.66)discard_fragment();
    }
    float3 rd=reflect(-view,n);
    float nv=saturate(dot(n,view));
    float nl=dot(n,l);
    float shadow=shadowAt(shadows,q.world,f);
    float3 glass=env(rd);
    float3 jade=float3(.0008,.080,.066);
    float3 porcelain=float3(.755,.832,.798);
    float3 base=mix(porcelain,jade,1.-pow(1.-saturate(strength),1.54));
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
    if(mode==4){
        float text=font(atlas,13,float2(p.x,-p.y*.32)*.422).x;
        c=mix(c,float3(.967,.976,.94),text*S(.89,.95,q.local.z));
    }
    if(mode==3){
        float2 q1=(float2(p.x,p.y*.213)-float2(-.289,0))*float2(.762,-.762);
        float2 q2=(float2(p.x,p.y*.213)-float2(.501,0))*float2(.843,-.843);
        float text=font(atlas,10,q1).x+font(atlas,14,q2).x*.8;
        c=mix(c,float3(.964,.97,.927),text*S(.88,.95,q.local.z));
    }
    if(q.params.y>=0.&&mode==0){
        float2 digits=float2(dot(n,f.rt.xyz),dot(n,f.up.xyz));
        float id=glyph(num,q.params.y,digits*.487)*S(.18,.61,nv);
        c=mix(c,float3(.983,.986,.93),id);
    }
    float fog=.39*S(.15,.99,(dz-f.up.w)/f.up.w);
    c=mix(c,milk,fog);
    float cut=S(10.82,11.42,t)*(1.-S(14.07,14.68,t))*S(-8.,-3.,q.world.x);
    c=mix(c,milk,cut);
    if(q.world.z<20.5&&t>7.68&&t<9.4)c=mix(c,milk,.93*S(7.7,8.21,t)*(1.-S(9.,9.399,t))*(1.-S(13.,20.,q.world.z)));
    float retract=S(16.55,17.18,t);
    if(t>16.55&&fract(hash(floor(q.pos.xy))+f.misc.z/f.misc.w)<retract)discard_fragment();
    return float4(min(c,1.),blur);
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
    float2 uv=float2(.5+d.x,(id+.5+8.*d.y)/16.);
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
    float title= S(17.09,17.77,t);
    float fors=S(-.42,.02,t)*(1-S(3.54,4.0,t));
    float tree=S(4.88,5.55,t)*(1-S(8.78,9.18,t));
    float unbal=S(10.8,11.65,t)*(1-S(13.98,14.57,t));
    float together=S(14.57,15.14,t)*(1-S(16.42,17.01,t));
    float mask=max(max(fors,tree),max(unbal,together));
    float ground=1.-S(.04,.78,r);
    float lighting=1.-.13*r*r+.032*ground+.024*sin(p.x*4.-p.y*2.+.49*t);
    float3 canvas=milk*lighting;
    c=mix(c,milk,mask*S(.644,.75,p.y)*.998);
    c=mix(c,milk,together*S(.607,.667,p.y)*.988);
    c=mix(c,milk,title*(1.-S(.216,.289,p.y)));
    c*=lighting;
    c=pow(max(c,0.),float3(1./2.2));
    float2 headline=0.;
    float2 sub=0.;
    if(fors>0){
        headline=textMask(type,p,0.,.806,1.074,fors,f.misc.x);
        sub=textMask(type,p,1.,.909,.86,fors,f.misc.x);
    }else if(tree>0){
        headline=textMask(type,p,2.,.799,.958,tree,f.misc.x);
        sub=textMask(type,p,3.,.909,.86,tree,f.misc.x);
    }else if(unbal>0){
        headline=textMask(type,p,4.,.803,.944,unbal,f.misc.x);
        sub=textMask(type,p,5.,.901,.863,unbal,f.misc.x);
    }else if(together>0){
        headline=textMask(type,p,6.,.792,.845,together,f.misc.x)+textMask(type,p,7.,.891,.847,together,f.misc.x);
        float tags=S(14.97,15.32,t)*(1.-S(16.11,16.46,t));
        sub=textMask(type,p+float2(.258,0),12.,.69,.464,tags,f.misc.x)+textMask(type,p-float2(.248,0),11.,.69,.464,tags,f.misc.x);
    }else if(title>0){
        headline=textMask(type,p,8.,.126,.995,title,f.misc.x);
        sub=textMask(type,p,9.,.218,.838,S(17.34,18.06,t),f.misc.x);
    }
    c=mix(c,float3(.052,.125,.111),headline.r);
    c=mix(c,float3(.083,.389,.335),headline.g);
    c=mix(c,float3(.132,.213,.198),sub.r);
    c+=.012*(hash(float2(i)+f.post.w*5.23)+hash(float2(i.yx)+.123*f.post.w)-1);
    output.write(float4(c,1.),i);
}
