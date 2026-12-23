#pragma once
// World coordinates. Z is the axis of the instrument, orthogonal to the paper.
float tap(float x,float dur=.36f){
    float h=x/dur;
    return S(-1,0,h)+.041f*sinf(h*12)*expf(-6*std::max(h,0.f))*S(-.05f,.08f,h);
}
float drumAngle(float t,int row){
    float d=t-.032f*abs(row-7);
    return (row%2?1:-1)*(.36f+.015f*row)*S(1.94f,3.8f,d)+.76f*S(2.08f,4.1f,t);
}
constexpr float R=28.52f,H=-1.18f,dy=1.59f;
float top(float t){return 1.24f+11.1f*S(2.51f,5.54f,t);}
void drum(float t){
    float pull=E(2.05f,4.03f,t);
    wheel(-23.68,R-.37,23.72,INK,8);
    for(int row=0;row<29;row++){
        float z=H-dy*row,ang=drumAngle(t,row);
        if(t<2.1&&abs(row-7)>5)continue;
        if(t>4.65&&row>1)continue;
        float dz=std::max(0.f,7.f-row)*.37f*pull;
        z+=dz;
        wheel(z-.79f,R+.015,.034,BRASS);
        wheel(z+.79f,R-.051,.071,DARKGOLD);
        wheel(z+.79f,R+.028,.025,GOLD);
        for(int i=-80;i<80;i++){
            int bit=(4639+(row-7)*160+i+4640)%4640;
            int val=inputBytes[bit/8]>>(7-bit%8)&1;
            bool hero=bit==4639;
            float a=i*(tau/160.f)+ang;
            V face=radial(a),xx=tanx(a);
            if(t<2.07&&abs(i)>12) continue;
            if(t>=2.07&&dot(F.cam.xyz-origin,face)<(R-4)*scale&&t<4.18f)continue;
            float wave=(t-1.60f)-sqrtf((float)(i*i+(row-7)*(row-7)*3))*.054f;
            float pulse=expf(-wave*wave*50);
            float glimmer=t-1.88f-.13f*(7-row)-.11f*a;
            pulse=std::max(pulse,S(1.88f,2.24f,t)*expf(-glimmer*glimmer*43.f));
            float rot=hero?PI*tap(t-1.6f,.46f):.145f*pulse;
            float rise=hero?.206f+.28f*sinf(PI*clamp1(rot/PI))+.09f*S(.1f,1.01f,t):.185f*pulse;
            rise+=.43f*pull*cosf(row*.83f+4*t);
            V p=(R+rise)*face+Z*z;
            V yy=Z*cosf(rot)+face*sinf(rot),zz=face*cosf(rot)-Z*sinf(rot);
            bool detailed=t<2.8f&&abs(i)<12&&abs(row-7)<7;
            Mesh& block=detailed?tile:mini;
            add(block,p,xx*.475f,yy*.66f,zz*.132f,hero?GREEN:INK,1,val,hero,pulse);
            if(detailed){
                rod(p-xx*.568f,p+xx*.568f,.084,BRASS);
                for(float s:{-1.f,1.f}){
                    add(smallcyl,p+xx*(s*.499f),face*.119f,Z*.119f,xx*.026f,DARKGOLD);
                    add(smallcyl,p+xx*(s*.521f),face*.111f,Z*.111f,xx*.012f,GOLD);
                    if(hero)for(float h:{-1.f,1.f}){
                        V at=p+yy*(h*.563f)+xx*(s*.397f);
                        rod(at-zz*.141f,at+zz*.141f,.019,BRASS);
                    }
                }
            }
        }
    }
}
int bits(const char *hex,int i){
    char c=hex[i/4];return ((c>='a'?c-87:c-48)>>(3-i%4))&1;
}
void rim(float z,float r,float thickness,int mat,float height,int count,float angle,float widen){
    for(int i=0;i<count;i++){
        float a=tau*i/count+angle;
        float w=i%5==0?widen*1.65f:widen;
        V rd=radial(a);
        add(bar,rd*(r-w)+Z*z,tanx(a)*thickness,rd*w,Z*height,mat);
    }
}
float hump1(float x){return expf(-x*x);}
void spindle(float t){
    if(t<2.47f||t>10.85f)return;
    float zz=top(t),jump=S(2.5f,4.f,t),swirl=E(3,8.7f,t);
    float rimZ=2.64f*jump;
    wheel(rimZ-.18f,R+.12,.16f,DARKGOLD);
    wheel(rimZ+.05f,R+.16,.093f,GOLD);
    wheel(rimZ+.19f,R-.11,.09f,INK,7,t*.2,340,.019);
    wheel(rimZ+.265f,R-1.08,.034f,BRASS);
    wheel(rimZ+.30f,R-1.27,.024f,GREEN,7,-t*.16,104,.125);
    rim(rimZ+.41f,R-.12f,.076f,BRASS,.13f,160,.63f*swirl,.28f);
    for(int i=0;i<80;i++){
        float a=tau*i/80-2*swirl;
        float h=jump*(1.16f+1.08f*cosf(6*a+t*3))*(1-S(4.45f,6.f,t));
        V f=radial(a),r=tanx(a);
        V o=f*26.1f+Z*(rimZ+.45f);
        rod(o,o+Z*(h+.17f),.11f,BRASS);
        sphere(o+Z*(h+.17f),.18f,i%4?GOLD:RED);
        if(t>2.68&&t<4.99){
            float wave=sinf(a-1.98f);
            add(stud,o+Z*(h+.17f),X*.19f,Y*.19f,Z*.19f,BRASS,12,hump1((t-3.38f-wave*.16f)*3.8f));
        }
    }
    // Telescoping train of alternating fluted brass and green enamel drums.
    for(int j=0;j<5;j++){
        float r=24.5f-2.10f*j;
        float h=lerp(rimZ+.43f,zz-1.7f,(j+1)*.2f);
        float a=(j%2?-1:1)*(.11f*t+swirl*1.47f);
        wheel(h-1.75,r,1.68,INK,8,a,172+4*j,.1);
        wheel(h-.12f,r+.055,.13f,BRASS);
        wheel(h,r-.17,.106f,j%2?SATIN:GREEN,7,a,135+4*j,.088);
        wheel(h+.12,r-1.78,.083f,GOLD);
        rim(h+.08,r-.32f,.13f,DARKGOLD,.125f,72,a,.27f);
    }
    wheel(zz-1.7f,15.68,.31,DARKGOLD);
    wheel(zz-1.24f,15.4,.26f,BRASS);
    wheel(zz-1.f,15.13,.125,INK,7,t*.08f,180,.051);
    rim(zz-.85f,15.1,.048,GOLD,.055,144,t*.08f,.23f);
    // Four independent tracks. Bit order winds counterclockwise from the outer ring.
    const char *before="598d5c683766b6c209faaf5ca6f6fc96";
    const char *after ="97f34356582782e726ec2527ebd735ae";
    int k=0,rank=0,count=0;
    for(int ring=3;ring>=0;ring--){
        int n=20+ring*8;
        float rad=5.75f+2.3f*ring;
        float trail=1-S(4.74f,7.7f,t);
        float lift=zz+trail*(3-ring)*1.38f;
        float spin=(ring%2?-1:1)*(.17f*t+1.7f*swirl)+(ring==3?.65f:ring==2?-2.17f:ring==1?-1.7f:.47f);
        wheel(lift-1.0f,rad+1.12f,.23f,INK);
        wheel(lift-.74f,rad+1.138f,.044f,BRASS);
        wheel(lift-.676f,rad+1.f,.03f,DARKGOLD,7,spin,n*4,.16);
        for(int i=0;i<n;i++,k++){
            int orig=bits(before,k),altered=bits(after,k);
            bool flip=orig!=altered;
            float u=float(rank)/64;
            float when=4.50f+2.6f*(u-.036f*sinf(tau*u));
            if(flip){if(t>=when)count++;rank++;}
            float a=tau*i/n+spin;
            float r=flip?PI*tap(t-when,.385):0;
            float height=(flip?.32f*sinf(r):0)+.04f*sinf(a*8+t*4);
            V rd=radial(a),xx=tanx(a),p=rd*rad+Z*(lift+height);
            V yy=-rd*cosf(r)+Z*sinf(r),norm=Z*cosf(r)+rd*sinf(r);
            add(tile,p,xx*.735f,yy*.979f,norm*.158f,GREEN,2,orig,flip?1:0,flip?hump1((t-when)*9.f):0);
            rod(p-xx*.935f,p+xx*.935f,.086f,BRASS);
            for(float s:{-1.f,1.f}){
                sphere(p+xx*(s*.788f),.115f,GOLD);
                rod(p+xx*(s*.855f),rd*rad+xx*(s*.855f)+Z*(lift-.681f),.052f,DARKGOLD);
                V o=rd*(rad+1.10f)+Z*(lift-.38f);
                if(s>0)rod(o-Z*.32f,o+Z*.23f,.049f,BRASS);
            }
        }
    }
    float c=zz+4.14f*(1-S(4.74f,7.7f,t));
    wheel(c-.43f,4.47f,.69f,DARKGOLD);
    wheel(c+.27f,4.52f,.19,BRASS);
    wheel(c+.43f,4.31f,.10,INK,7,-.135*t,120,.11);
    wheel(c+.55f,3.77f,.11,GOLD);
    wheel(c+.66f,3.61f,.11,GREEN,3,count);
    for(int i=0;i<12;i++)sphere(radial(i*PI/6)*4.06f+Z*(c+.56f),.083,i%3?GOLD:RED);
}
V logoPos={-370,345.6334f,0};
void brand(float t){
    if(t<15.45f)return;
    origin=logoPos;scale=1;
    float p=E(15.66f,17.44f,t);
    const V points[]={{0,11,0},{13,-10,0},{-13,-10,0},{6.5,.5,0},{0,-10,0},{-6.5,.5,0}};
    V b[6];
    float pitch=(1-p)*2.74f,turn=(1-p)*1.54f;
    for(int i=0;i<6;i++){
        float rise=E(15.60f+i*.036f,17.20f+i*.034f,t);
        V v=points[i]*(1+.20f*sinf(PI*rise));
        b[i]=(tanx(turn)*v.x+(-radial(turn)*cosf(pitch)+Z*sinf(pitch))*v.y)
          +Z*(lerp(1,5,rise)+sinf(rise*PI)*(i%2?3.8f:7.9f));
        float r=(i<3?2.65f:2.23f)*(.03f+.97f*rise);
        sphere(b[i],r,i<3?GREEN:BRASS,ball);
        if(p>.16f){
            add(disc,b[i]+Z*(r*.867f),X*r*.46f,Y*r*.46f,Z*(r*.066f),i<3?BRASS:GREEN);
            add(disc,b[i]+Z*(r*.93f),X*r*.33f,Y*r*.33f,Z*(r*.05f),i<3?GREEN:GOLD);
        }
    }
    for(auto e:std::vector<std::pair<int,int>>{{0,3},{3,1},{1,4},{4,2},{2,5},{5,0},{3,4},{4,5},{5,3}}){
        V l=b[e.first],r=b[e.second],d=r-l;
        float q=E(15.65,17.25,t)*.75f+.02f;
        rod(l,r,q,GREEN,disc);
        for(float s:{.23f,.77f}){
            rod(l+d*(s-.042f),l+d*(s+.042f),q*1.08f,BRASS,disc);
            rod(l+d*(s-.023f),l+d*(s+.023f),q*1.11f,GOLD,disc);
        }
    }
}
void scene(float t){
    float z=H-dy*7,head=top(t);
    float theta=spline(t,{{0,-.019f},{1.18,0},{2.02,.001},{3.55f,1.75f},{4.55f,2.48f},{5.95f,3.43f},{7.50f,6.13f},{8.68f,6.32f},{10.82f,tau}});
    float scaleIn=E(8.96f,10.65f,t);
    scale=1-.835f*scaleIn;
    origin=Z*(-.55f*scaleIn);
    float el=spline(t,{{0,-.34},{1.3,.047},{2.25,.098},{3.17,.195},{4.19,.45},{5.1,.49},{6.38,.82},{7.76,1.48},{9.32,1.568},{10.7,1.50},{12.45,1.39},{14.73,1.42},{15.86,1.26},{16.48,1.12},{17.65,1.52},{20,PI/2}});
    float pan=spline(t,{{0,-.68},{1.1,0},{1.9,.015},{2.85,.37},{3.6,.22},{4.27,-.38},{5.2,-.17},{6.5,.12},{7.89,0},{10,0},{11.24,-.07},{12.82,.085},{14.91,-.08},{15.84,.21},{16.7,-.23},{17.8,0}});
    float roll=spline(t,{{0,.37},{1.42,.047},{2.24,-.075},{3.5,-.415},{4.47,-.18},{5.55,.29},{6.4,.15},{7.78,0},{10.7,-.04},{12,.038},{13.35,-.014},{14.9,.028},{16.08,-.105},{17.8,0}});
    float width=spline(t,{{-.35,4.32},{0,3.69},{1.19,2.53},{1.78,2.56},{2.34,4.48},{3.46,30.5},{3.92,34.2},{4.75,12.65},{5.29,9.26},{6.1,15.5},{7.31,29.5},{8.39,40.0},{9.08,49.2},{9.86,75},{10.49,222},{10.98,1172},{11.19,1183},{11.76,285},{12.04,274},{12.36,465},{12.67,291},{13.04,274},{13.58,584},{14.25,328},{15.08,272},{15.90,1010},{16.15,840},{16.82,158},{17.23,119},{17.79,111},{20.12,104}});
    float rad=spline(t,{{0,R+.477f},{1.0,R+.421f},{1.38,R+.73f},{1.7,R+.43f},{2.71,R+.63f},{3.53,26.2},{4.07,15.56},{4.84,12.57},{5.32,12.26},{5.81,10.22},{6.45,6.48},{7.5,0}});
    float h=spline(t,{{0,z+.41f},{1.78,z+.265f},{2.26,z+.35f},{3.38,-3.15},{4.05,7.36},{4.84,11.31},{5.43,12.89},{5.91,13.77},{6.3,14.08},{7.25,12.74},{8.85,12.64},{10.58,0}});
    V target=radial(theta)*rad+Z*h;
    target-=Y*(3.96f*S(6.90,8.23,t)*(1-S(8.86,9.88,t)));
    if(t>8.68f)target+=Y*spline(t,{{8.68,0},{10.0,-1},{10.44,-23},{11.00,-38},{11.21,-62},{11.79,-212},{12.04,-219},{12.66,-290},{13.05,-296},{13.60,-224},{14.4,-217},{15.17,-205},{15.98,1},{16.40,240},{16.82,332},{17.88,325.1},{20,326.8}});
    if(t>10)target+=X*spline(t,{{10,0},{10.48,12},{11.03,125},{11.73,128},{12.02,133},{12.67,519},{13.08,521},{13.82,167},{14.57,128},{15.09,125},{15.85,-11},{16.36,-296},{16.91,-370},{20,-370}});
    float k=spline(t,{{0,1.59},{2,1.31},{3.4,.84},{4.75,1.19},{6.43,1.36},{7.79,1.47},{10,1.37},{11.48,1.6},{16,1.4},{18,1.82}});
    float dof=spline(t,{{0,.08},{1.43,.051},{2.12,.081},{3.48,.018},{4.86,.040},{5.94,.038},{7.36,.035},{8.37,.028},{9.85,.04},{11.2,.013},{11.89,.024},{12.8,.03},{13.47,.019},{15.22,.038},{16.32,.033},{17.45,.025}});
    float sh=(t<10.9f)?std::min(85.f,std::max(7.f,width*1.9f)):140.f;
    V sun=normalize(V{-.62f,-1.f,.86f}+V{-.35f,1.93f,.47f}*S(2.23f,4.65f,t));
    camera(t,target,theta+pan,el,roll,width,k,dof,t>15.4f?logoPos:target,sh,sun);
    F.logo=v4(logoPos,0);
    if(t<10.78){if(t<4.8f||t>7.38f)drum(t);spindle(t);}
    brand(t);
    origin=O;scale=1;
    float pageZ=-50.f*(1-E(8.54f,10.24f,t));
    F.paper=Q{pageZ,scaleIn,0,0};
    if(t>2.24f&&t<=8.6f)add(flat,F.cam.xyz+F.fw.xyz*222.f,F.rt.xyz*184.f,F.up.xyz*184.f,Z,STONE,13);
    if(t>8.6f)add(flat,Z*pageZ,X*5500.f,Y*5500.f,Z,PAGE);
}
