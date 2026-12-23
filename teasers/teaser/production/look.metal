#include <metal_stdlib>
using namespace metal;
constant float PI=3.14159265f;
constant float TAU=6.28318531f;
struct Frame { float4 cam,rt,up,fw,light,sc,lx,ly,misc,paper,logo,post; };
struct Vertex { float3 p,n; };
struct Obj { float4 x,y,z,p,data; };
struct Raster { float4 pos [[position]]; float3 local,n,world; float4 params [[flat]]; float mat [[flat]]; float3 norm; };
constexpr sampler rep(filter::linear,address::clamp_to_edge,mip_filter::linear);
constexpr sampler ani(filter::linear,address::clamp_to_edge,mip_filter::linear,max_anisotropy(4));
constexpr sampler ss(filter::linear,address::clamp_to_edge,compare_func::less_equal);
float S(float a,float b,float x){return smoothstep(a,b,x);}
float sq(float k){return k*k;}
float hump(float x,float s){return exp(-sq(x/s));}
float hash(float2 p){return fract(52.9829189f*fract(dot(float2(.06711056f,.00583715f),p)));}
float3 toWorld(float3 p,Obj o){return o.p.xyz+p.x*o.x.xyz+p.y*o.y.xyz+p.z*o.z.xyz;}
float3 projectShadow(float3 p,constant Frame&f){
    float3 d=(p-f.sc.xyz)/f.light.w;
    return float3(dot(d,f.lx.xyz)*2,dot(d,f.ly.xyz)*2,.5-dot(d,f.light.xyz)*.22);
}
vertex float4 shadowV(device Vertex* v[[buffer(0)]],device Obj* objs[[buffer(1)]],constant Frame&f[[buffer(2)]],uint i[[vertex_id]],uint j[[instance_id]]){
    return float4(projectShadow(toWorld(v[i].p,objs[j]),f),1);
}
vertex Raster sceneV(device Vertex* v[[buffer(0)]],device Obj* objs[[buffer(1)]],constant Frame&f[[buffer(2)]],uint i[[vertex_id]],uint j[[instance_id]]){
    Raster d;
    Obj o=objs[j];
    d.local=v[i].p;
    d.world=toWorld(v[i].p,o);
    float3 to=d.world-f.cam.xyz;
    float depth=dot(f.fw.xyz,to);
    float2 xy=2*f.rt.w*float2(dot(to,f.rt.xyz),dot(to,f.up.xyz));
    d.pos=float4(xy+2*f.post.xy*depth/f.misc.x,.999999*depth-.0045,depth);
    float3 n=v[i].n;
    d.norm=n;
    d.n=normalize(normalize(o.x.xyz)*n.x+normalize(o.y.xyz)*n.y+normalize(o.z.xyz)*n.z);
    d.params=o.data;
    d.mat=o.p.w;
    return d;
}
float shadowFactor(depth2d<float> sm,float3 p,constant Frame& f,float radius){
    float3 s=projectShadow(p,f);
    float m=max(abs(s.x),abs(s.y));
    if(m>.999||s.z<0||s.z>1)return 1;
    float2 uv=s.xy*float2(.5,-.5)+.5;
    float a=0;
    float2 d=float2(.788,.615)*(radius/f.misc.y);
    for(int i=0;i<10;i++){
        a+=sm.sample_compare(ss,uv+d*sqrt((i+.25)*.1),s.z-.000061);
        d=float2(-.73737*d.x+.67549*d.y,-.67549*d.x-.73737*d.y);
    }
    return mix(.1*a,1.,S(.79,.99,m));
}
float number(texture2d<float> g,float digit,float2 p) {
    float2 base=float2(fmod(digit,4.),floor(.25*digit));
    float inside=step(max(abs(p.x),abs(p.y)),.49);
    float2 uv=(base+.5+float2(1,-1)*clamp(p,-.49,.49))*.25;
    return inside*g.sample(ani,uv).r;
}
float rect(float2 p,float2 b,float r){
    float2 d=abs(p)-b+r;
    return length(max(d,0.))+min(max(d.x,d.y),0.)-r;
}
float line(float v,float width,float aa){return 1-S(width-aa,width+aa,abs(v));}
float3 studio(float3 r,float rough,float t){
    // Long overhead silks, negative fill, a warm stripbox and a pair of small hot reflectors.
    float a=.19*sin(t*.62)+.09*t;
    r.xy=float2(cos(a)*r.x+sin(a)*r.y,-sin(a)*r.x+cos(a)*r.y);
    float z=r.z;
    float u=.55*r.x+.835*r.y;
    float g=.835*r.x-.55*r.y;
    float3 env=mix(float3(.032,.044,.052),float3(.41,.56,.63),S(.1,1.,z));
    env+=float3(1.6,1.23,.83)*(1-S(.09,.104+rough,abs(z+.44)))*S(-.9,-.05,r.x);
    env+=float3(1.1,.82,.47)*hump(z+.66,.036+.21*rough);
    env+=float3(3.5,3.23,2.84)*(1-S(.22,.237+rough,abs(g-.22)))*S(-.31,-.08,z)*S(.04,.34,u);
    env+=float3(1.8,2.47,2.84)*(1-S(.04,.057+rough,abs(g+.37)))*S(-.41,.24,z)*S(.26,.66,u);
    env+=float3(2.2,1.53,.77)*hump(u+.18,.048+rough)*S(.5,.81,-g);
    env+=float3(4.2,3.78,3.3)*hump(dot(r,normalize(float3(.16,-.94,.47)))-1,.029+rough*.26);
    return env;
}
float3 paper(float2 p,float t,float s,texture2d<float> valid,texture2d<float> reject,constant Frame& f){
    float2 point=float2(p.x+472.,377.6334-p.y);
    float2 uv=point/float2(1200,800);
    float3 base=float3(243,239,231)/255.;
    float3 a=valid.sample(ani,uv).rgb;
    float3 b=reject.sample(ani,uv).rgb;
    float r=length(point-float2(1070,675));
    float progress=S(13.07,13.16,t-r*.00049);
    float hide=S(16.26,16.92,t+min(.34,length(p-f.logo.xy)*.00099));
    float3 c=mix(a,b,progress);
    float margin=min(min(point.x,point.y),min(1200-point.x,800-point.y));
    c=mix(base,c,S(-.5,.5,margin)*(1-hide));
    // A physical pointer in the coordinate system of the captured interface.
    float e=S(12.0,12.99,t);
    float2 rel=point-mix(float2(667,726),float2(1081,678),e);
    float2 tip=(rel+float2(0,sin(e*PI)*21))/(1-.24*hump(t-13,.066));
    float body=max(max(.2*tip.y-tip.x,tip.x-.99*tip.y),tip.y+.46*tip.x-21.);
    float stem=rect(float2(dot(tip,float2(.91,-.41)),dot(tip,float2(.41,.91)))-float2(1.53,21),float2(2.33,6),.33);
    float d=min(body,stem);
    float opacity=S(11.92,12.23,t)*(1-S(13.21,13.49,t));
    c=mix(c,mix(float3(.99),float3(.06,.085,.076),1-S(-.45,.45,d)),opacity*(1-S(1.09,1.95,d)));
    float ring=S(12.93,13.04,t)*(1-S(13.08,13.41,t))*line(length(rel)-8.-max(t-13.,0.)*132.,1.45,.8);
    c=mix(c,float3(.69,.26,.11),ring);
    float show=S(9.11,9.93,t);
    float q=length(p)/max(1.,29.*(1.-.835*f.paper.y));
    c=mix(float3(.098,.158,.168),c,show);
    c*=1.-.23*exp(-q*q*.64)*(1-S(9.93,10.54,t));
    float2 v=(p-f.logo.xy);
    float dist=length(v);
    float aa=max(.012,fwidth(dist));
    float theta=atan2(v.y,v.x);
    float dial=0;
    if(t>15.5){
        float phase=dist+.37*cos(12*theta+dist*.031+t*.63)+.55*cos(6*theta-t*.48);
        float ripple=abs(fract(phase*.63)-.5);
        dial=line(ripple,.023,min(.4,aa*.47))*(1-S(.16,.55,aa));
        dial*=S(11,25,dist)*(1-S(29.,74.,dist))*(.78+.22*cos(26*theta));
        dial+=.53*line(dist-19.3,.043,aa)+.86*line(dist-20.46,.041,aa);
        dial+=.85*S(.968,.992,cos(theta*120))*(1-S(.06,.35,aa))*line(dist-19.78,.23,aa);
        dial*=S(16.4,17.5,t)*S(-24.,-12.,v.y);
        c-=float3(.22,.26,.24)*dial*.38;
        c*=1.-hide*(.069*hump(dist,14.)+.125*(1.-s));
        c+=hide*float3(.024,.021,.012)*cos(v.x*.026+v.y*.017);
    }
    float roll=(.5+.5*cos(p.x*.018+p.y*.012-t*.9));
    c*=1-.038*roll;
    return pow(max(c,0.),float3(2.2));
}
fragment float4 paint(Raster d[[stage_in]],constant Frame& f[[buffer(0)]],depth2d<float> shadowMap[[texture(0)]],
  texture2d<float> glyph[[texture(1)]],texture2d<float> valid[[texture(2)]],texture2d<float> reject[[texture(3)]],texture2d<float> type[[texture(4)]]){
    float t=f.cam.w;
    float3 n=normalize(d.n),l=f.light.xyz,v=normalize(f.cam.xyz-d.world);
    float dz=dot(d.world-f.cam.xyz,f.fw.xyz);
    float coc=f.fw.w*(1.-f.up.w/dz)*f.misc.x;
    float sh=shadowFactor(shadowMap,d.world,f,t>15.5?13.:3.);
    float3 p=d.local;
    int mat=int(d.mat+.1),mode=int(d.params.x+.1);
    if(mode==13){
        float2 uv=d.pos.xy/f.misc.x;
        float3 bg=mix(float3(.0017,.005,.005),float3(.042,.109,.105),.88*hump(uv.x+.67*uv.y-.37,.392));
        float2 ray=float2(atan2(v.y,v.x),v.z);
        // Small points of light in the distance, projected through the same lens.
        float dust=0.;
        for(int i=0;i<3;i++){
            float2 q=ray*(i==0?18.:i==1?34.:53.)+float2(3.821*i,t*.117);
            float2 tile=floor(q);
            float lw=hash(tile*7.375+20.);
            float2 pos=float2(hash(tile*9.751),hash(tile*4.421+.27))*.78+.11;
            float phase=length(fract(q)-pos);
            dust+=smoothstep(.57,.98,lw)*hump(phase,.039+.037*lw)*(.55+.45*sin(t*2.+lw*121.));
        }
        float blur=clamp(f.fw.w*f.misc.x,.008*f.misc.x,.026*f.misc.x);
        float3 sky=mix(bg+dust*float3(.87,.613,.272)*.86,float3(.006,.015,.019),S(5.72,6.82,t));
        return float4(sky,blur);
    }
    if(mat==6){
        return float4(paper(d.world.xy,t,sh,valid,reject,f),coc);
    }
    float front=abs(d.norm.z);
    float ndv=max(.001,dot(n,v));
    float nl=dot(n,l);
    float3 refl=reflect(-v,n);
    float rr=length(p.xy);
    float aa=clamp(fwidth(p.x)+fwidth(p.y),.0001,.2);
    float alpha=atan2(p.y,p.x);
    float3 ink=float3(.0036,.021,.021),green=float3(.007,.137,.111),red=float3(.69,.049,.018);
    float3 ivory=float3(.92,.832,.646);
    float3 bronze=float3(.97,.648,.267),rose=float3(.58,.285,.097);
    float3 albedo=mat==0?ink:mat==1?bronze:mat==2?rose:mat==3?green:mat==4?ivory:mat==5?red:mat==7?float3(1.,.806,.497):mat==10?float3(.041,.066,.066):ink;
    float metal=float(mat==1||mat==2||mat==7||mat==10);
    float rough=mat==2?.14:.058;
    float bright=0.,ao=1.;
    float coat=1.;
    if(mode==1||mode==2){
        bool back=p.z<0;
        bool changing=d.params.z>.5;
        float digit=(back&&changing)?1.-d.params.y:d.params.y;
        float2 coords=float2(p.x,back?-p.y:p.y);
        float sd=rect(coords,float2(.97,.976),.128);
        float bezel=S(-.042-aa*.4,-.015+aa*.4,sd);
        float gold=line(sd+.112,.008,aa*.56);
        float hero=(mode==1&&changing)?1.:0.;
        float2 at=coords*float2(.593,.755);
        float mark=number(glyph,digit,at);
        float shadowInk=number(glyph,digit,at+float2(-.006,.008));
        float edgeInk=number(glyph,digit,at-float2(-.003,.004));
        float2 where=(coords-float2(0,.661))*float2(5.01,6.92);
        float sigil=glyph.sample(ani,(float2(3.5,2.5)+float2(1,-1)*clamp(where,-.49,.49))*.25).g;
        sigil*=step(max(abs(where.x),abs(where.y)),.498);
        float id=number(glyph,10.,(coords-float2(0.,-.65))*float2(1.98,2.83));
        float ribs=line(coords.y+.65,.004,aa*.45)*S(.28,.31,abs(coords.x))*(1.-S(.48,.52,abs(coords.x)));
        float tag=max(max(sigil,id),ribs)*hero;
        float cx=coords.x*.73,cy=coords.y;
        float phi=atan2(cy,cx);
        float weave=cos(197.*sqrt(cx*cx+cy*cy)+5.*sin(14.*phi+coords.y*2.41+coords.x*1.52));
        float fine=.5+.5*cos(coords.y*463.+sin(21.*cx)*1.6);
        float machining=(.098*weave+.11*fine)*saturate(1.-aa*57.);
        float f=hash(floor(coords*643.));
        albedo*=1.+machining+.081*(f-.5);
        if(back&&changing)albedo=red*(.91+machining+.1*(f-.5));
        if(mode==1&&hero<.5)albedo*=.63+2.8*d.params.w;
        albedo*=.84+.21*coords.y+.18*saturate(1.-length(coords));
        albedo*=1.-.65*shadowInk;
        float m=clamp(max(mark,gold*(hero>.5?.98:.52)),0.,1.);
        albedo=mix(albedo,ivory,m);
        if(hero>.5){
            float foil=.78+.26*sin(6.*cy+cx*2.+t*3.3)+.08*f;
            albedo=mix(albedo,foil*float3(.98,.813,.48),mark);
            albedo=mix(albedo,bronze,tag*.93);
        }
        albedo+=.3*max(edgeInk-mark,0.)*float3(1.,.73,.29);
        float inlay=line(sd+.166,.0045,aa*.55);
        albedo=mix(albedo,bronze,inlay*.73*hero);
        if(hero>.5)bezel=max(bezel,line(sd+.087,.018,aa*.47));
        albedo=mix(albedo,bronze,bezel);
        metal=max(bezel,gold*.45);
        bright=(mark*(hero>.5?.235:.105)+tag*.095)*(1-bezel);
        if(hero>.5)metal=max(metal,.18*mark);
        float arc=hump(coords.x+coords.y*.52+sin(t*3.5+1.)*1.71,.36);
        bright+=arc*.053*(.26+hero);
        if(mode==2)bright*=.91;
        coat=mix(.6,1.,max(bezel,1-front));
        ao=.43+.57*S(-.05,.94,front);
        if(mode==1&&hero<.5){ao*=.65+.26*d.params.w;bright*=.58;}
        if(mode==2)ao*=.95;
    }else if(mode==3&&front>.8){
        float2 u=float2(p.x,p.y-.021);
        float digit=u.x<0?floor(d.params.y*.1):fmod(d.params.y,10.);
        float mark=number(glyph,floor(d.params.y*.1),(u+float2(.25,0))*float2(1.013,.891)) + number(glyph,fmod(d.params.y,10.),(u-float2(.25,0))*float2(1.013,.891));
        float gold=line(rr-.897,.006,aa*.55)+line(rr-.942,.012,aa*.6)+line(rr-.72,.0028,aa*.5);
        float etch=.5+.5*cos(rr*430.+2.*cos(alpha*14));
        albedo=mix(ink*(.82+.38*etch),bronze,saturate(gold));
        albedo=mix(albedo,ivory,mark);
        bright=.45*mark;
        metal=saturate(gold);
        coat=.45;
    }else if(mode==7||mode==8){
        float period=(alpha+d.params.y)*d.params.z;
        float flute=S(.68,.9,cos(period))*(1-S(.92,3.,fwidth(period)));
        float band=step(1.-d.params.w,rr);
        float ticks=band*flute;
        if(mode==7){
            albedo=mix(albedo,bronze,.87*ticks);
            metal=max(metal,ticks);
            ao=.74;
        }else{
            albedo=mix(albedo,rose,.4*flute);
            metal=.5*flute;
            ao=.27;
        }
    }
    float fuzz=hash(floor(float2(alpha*88,rr*2780)));
    float3 env=studio(refl,rough,t);
    float brush=.5+.5*sin(rr*981.+.5*sin(alpha*70.));
    env*=.775+.225*brush;
    float bounceMask=.4+.6*hump(dot(n,v)-1.,.31);
    float3 maincol=float3(1.,.905,.77);
    float3 bounce=float3(.021,.064,.082)+float3(.115,.12,.094)*(.5+.5*n.z);
    float wrap=saturate(.12+nl*.88);
    float3 diffuse=albedo*(bounce+(.09+.91*sh)*wrap*1.32*maincol);
    float fres=pow(1.-min(ndv,1.),5.);
    float hotspot=pow(saturate(dot(refl,l)),154.);
    float3 reflection=env*(.14+.86*sh)+sh*hotspot*maincol*4.;
    float glint=pow(saturate(dot(refl,normalize(float3(-.46,-.77,.19)))),45.);
    reflection+=glint*float3(1.,.72,.43)*2.;
    reflection*=.74+.26*bounceMask;
    float3 glazed=diffuse+reflection*(.035+fres*.42)*coat+bright*ivory;
    float3 spec=(.18*diffuse+(.70+.3*fuzz)*reflection*mix(albedo,float3(1.),fres*.79))*(.94+.14*wrap);
    float3 c=mix(glazed,spec,metal)*ao;
    if(mode==2)c+=float3(.15,.069,.011)*d.params.w*(.22+.78*metal);
    if(mode==12)c+=float3(4.,1.52,.33)*d.params.y;
    if(mode==1&&d.params.z<.5){
        float k=d.params.w*S(1.78,2.33,t);
        c+=k*float3(.81,.382,.089)*(.13+metal*.88+bright*5.1);
        c+=float3(.009,.015,.019)*S(2.11,2.87,t);
    }
    if(t<10.8){
        float edge=length(d.pos.xy/f.misc.x-.5);
        float lightBand=hump(dot(d.pos.xy/f.misc.x-.5,float2(.859,.511))+.27*sin(t*2.43+.42),.34);
        c*=.82+.39*(1-S(0.,.54,edge))+.23*lightBand;
        c*=1.-.41*(1.-sh);
        c*=1.-.20*S(.13,.50,edge);
        c*=1.-.19*metal*(1.-lightBand);
    }
    c=min(c,6.);
    float3 high=max(c-.68,0.);
    c=min(c,.68)+high/(1.+high*3.125);
    c=mix(c,float3(.008,.133,.106),S(10.10,10.64,t)*(1.-S(11.,15.,t)));
    return float4(c,clamp(coc,-80.,80.));
}
// Depth-aware concentric disc gather with a different aperture phase per temporal sample.
kernel void blur(texture2d<float,access::sample> input [[texture(0)]],texture2d<float,access::read_write> output [[texture(1)]],
  constant Frame&f[[buffer(0)]],uint2 i[[thread_position_in_grid]]){
    constexpr sampler sm(filter::linear,address::clamp_to_edge);
    float w=f.misc.x;
    float2 uv=(float2(i)+.5)/w;
    float4 orig=input.sample(sm,uv);
    float radius=min(w*.036,abs(orig.a));
    float3 c=orig.rgb;
    float angle=TAU*hash(float2(i)+f.misc.z*45.54);
    float2 spin=float2(cos(angle),sin(angle));
    if(radius>.55){
        float sum=1.;
        int n=radius>4?32:14;
        for(int j=0;j<n;j++){
            float r=radius*sqrt((j+.5)/n);
            float4 q=input.sample(sm,uv+spin*(r/w));
            float weight=S(r-1.3,r+.72,abs(q.a));
            if(orig.a<0&&q.a>orig.a+1.)weight*=.18;
            sum+=weight;c+=q.rgb*weight;
            spin=float2(-.737369*spin.x+.67549*spin.y,-.67549*spin.x-.737369*spin.y);
        }
        c/=sum;
    }
    float3 acc=(f.misc.z>0.?output.read(i).rgb:float3(0))+c/f.misc.w;
    output.write(float4(acc,1),i);
}
float2 label(texture2d<float> type,float2 p,float row,float y,float width,float rise){
    float2 l=(p-float2(.5,y+.038*sq(1.-rise)))/width;
    float2 a=float2(l.x+.5,(l.y+(row+.5)*.125));
    constexpr sampler s(filter::linear,address::clamp_to_edge,mip_filter::linear);
    float2 mask=type.sample(s,a,level(max(0.f,log2(2048./(width*1400.))))).rg;
    return abs(l.x)<.5&&abs(l.y)<.0625?mask*rise:float2(0);
}
kernel void finish(texture2d<float,access::sample> input [[texture(0)]],texture2d<float,access::write> output [[texture(1)]],
  texture2d<float,access::sample> type[[texture(2)]],constant Frame&f[[buffer(0)]],uint2 i[[thread_position_in_grid]]){
    constexpr sampler sm(filter::linear,address::clamp_to_edge);
    float2 p=(float2(i)+.5)/f.misc.x;
    float t=f.post.z;
    float3 c=input.sample(sm,p).rgb;
    float r=length(p-.5);
    float first=1-S(8.94,10.12,t);
    float intro=S(-.42,.02,t)*(1-S(2.11,2.63,t));
    float description=S(6.90,7.43,t)*(1-S(9.04,9.55,t));
    float outro=S(17.05,17.72,t);
    float vignette=1.-.45*r*r*first-.101*r*r*(1-first);
    if(first>.0){
        float3 glow=0.;
        float2 h=float2(.00299,.00319);
        for(int j=0;j<18;j++){
            float3 q=input.sample(sm,p+h).rgb;
            glow+=q*smoothstep(.556,.887,q.r);
            h=float2(-.7383*h.x+.706*h.y,-.706*h.x-.7383*h.y)*1.075;
        }
        c+=first*glow*float3(.0066,.0056,.0045);
    }
    c*=vignette;
    c*=1.-.87*intro*(1.-S(.185,.346,p.y));
    c*=1.-.953*description*S(.534,.773,p.y);
    c*=1.04;
    c+=float3(.0006,.0017,.0012)*first;
    c=mix(c,pow(max(c,.0002),float3(1.096)),first);
    c+=float3(.0008,.002,.002)*first;
    c=pow(saturate(c),float3(.454545));
    if(intro>0){
        float2 m=label(type,p,0.,.197,.959,intro);
        float2 title=label(type,p,6.,.088,.662,intro);
        c=mix(c,float3(.94,.91,.83),title.r);
        c=mix(c,float3(1.,.972,.91),m.r);
        c=mix(c,float3(1.,.819,.521),m.g);
    }
    if(description>0){
        float2 m=label(type,p,1.,.77,.939,description);
        float2 n=label(type,p,2.,.874,.86,description);
        c=mix(c,float3(1.,.963,.881),m.r+n.r);
        c=mix(c,float3(1.,.797,.504),m.g);
    }
    if(outro>0){
        float2 m=label(type,p,3.,.57,1.112,outro);
        float2 a=label(type,p,4.,.70,.786,S(17.26,17.84,t));
        float2 b=label(type,p,5.,.756,.786,S(17.37,17.98,t));
        c=mix(c,float3(.072,.121,.115),m.r);
        c=mix(c,float3(.084,.384,.336),m.g);
        c=mix(c,float3(.151,.187,.177),a.r+b.r);
    }
    float grain=hash(float2(i)+f.post.w*17.73)+hash(float2(i.yx)+f.post.w*1.641)-1.;
    c+=grain*(.012+.009*first);
    output.write(float4(c,1.),i);
}
