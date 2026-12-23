// Concept frame study. This sits on top of the original Metal renderer.
// Local seconds. The leaf itself holds the same x and z for the whole shot.
void tipTile(V p,float w,float h,float d,float ink){
    tip.items.push_back({v4(X*w),v4(Z*h),v4(-Y*d),v4(p,1),Q{ink,-1,0,0}});
}
void leaf(float s,V root) {
    constexpr int starts[]={12,15,1,6,8,4,7,2,4,0,2,2,4,10,2,13,10,8,11,12,14,10,4,9,15,10,12,13,13,1,4,2};
    const float spread=E(.03,.95,s);
    const float together=E(1.42,2.54,s);
    const float scale=spread*(1-E(4.68,5.62,s));
    const float flow=S(3.46,4.08,s);
    const float out=S(4.06,4.53,s);
    V hub=root-Z*(6.29f*scale);
    V stem=root+V{-7,1,7};
    link(stem,root,.13,.71);
    node(root,1.14f+.13f*pulse(s-4.55,.16),.84+.16*out,3);
    circlet(root,1.49+.19*pulse(s-4.55,.20),.92f,atan2f(F.rt.y,F.rt.x));
    if(scale<.033) return;
    link(hub,root,.084,.19);
    if(out>0) {
        link(hub,root,.117,.97,out);
        node(onCurve(hub,root,out),.302,1);
    }
    node(hub,.608f*scale*(1.+.22*pulse(s-4.08,.16)),.31+.69*flow);
    circlet(hub,.805*scale,.68+.29*flow);
    for (int i=0;i<32;i++) {
        float u=i-15.5f,dist=abs(i-14);
        float hero=i==14?1.f:0.f;
        float unfold=1-E(1.46,2.61,s);
        float h=hero*unfold;
        float lift=std::min(1.f,dist*.78f)*unfold;
        float y=2.4f*lift-.46f*h+.75f*sinf(i*.16f+.4f*s);
        float z=-u*.414f+lift*copysignf(.54f,14-i);
        float slip=E(.05f+dist*.019f,.89f+dist*.019f,s);
        float reveal=1-unfold*(1-hero)*.87f;
        V tip=hub+V{-4.21f,y,z}*scale*slip;
        V end=hub+Z*z*.044f*scale;
        if(slip<.03f)continue;
        float rounds=lerp(0,15,sat(.95f,3.42f,s));
        float wave=std::min(15.f,rounds+starts[i]);
        float done=S(14.5f,15.f,wave);
        link(tip,end,.020f*scale,(.17+.48*done)*reveal,1,4);
        if(flow>0) {
            link(tip,end,.036f*scale,.91,flow,4);
            V pos=tip+(end-tip)*V{flow,S(0,1,flow),S(0,1,flow)};
            if(flow<.91)node(pos,.106f,.99f);
        }
        float ext=.955f*slip*scale;
        float rad=scale*slip*(1+.27f*h-.31f*lift);
        V start=tip-X*ext*(15-starts[i]);
        link(tip-X*ext*15,tip,.012f*rad,.09,1,4);
        if(wave>starts[i])link(start,tip-X*ext*(15-wave),.027f*rad,.91*reveal,1,4);
        for(int j=0;j<16;j++){
            V p=tip-X*ext*(15-j);
            float have=j>=starts[i]?S(j-.53,j,wave):0;
            float lit=j>=starts[i]?pulse(j-wave,.65f)*(1-done):0;
            float tc=(j==15)*done;
            float q=rad*(1+.3*lit+.12*tc);
            float ink=(.042f+.11f*(j>=starts[i])+.68f*have+.25f*lit+.16f*tc)*reveal;
            p-=Y*rad*(.138*lit+.16*tc);
            if(j==starts[i]){
                node(p,.165f*q,.85f*reveal);
                circlet(p,.204f*q,.94*reveal);
            } else if(j==15){
                node(p,.162f*q,ink);
            } else {
                tipTile(p,.241*q,.111*q,.145*q,ink);
            }
        }
    }
}

void scene(float t) {
    T=t;
    V root={8.34f,0,8.48f};
    float x=spline(t,{{0,8.34},{.31,7.99},{1.,-6.17},{1.48,-4.5},{2.64,0},{3.56,0},{4.61,3.68},{5.43,8.34}});
    float z=spline(t,{{0,7.5},{.31,6.62},{1.,1.83},{1.48,1.83},{2.64,0},{3.56,0},{4.61,1.71},{5.43,7.5}});
    float w=spline(t,{{0,14},{.31,10},{1.,7.6},{1.48,7.78},{2.64,24},{3.56,24},{4.61,18.35},{5.43,14}});
    float phi=spline(t,{{0,-.9},{1.,-.694},{1.64,-.477},{2.64,.128},{3.56,-.06},{4.61,-.273},{5.43,-.82}});
    float roll=spline(t,{{0,0},{1.,.153},{1.64,.099},{2.64,-.036},{3.56,0},{4.61,.09},{5.43,.22}});
    float el=spline(t,{{0,-.11},{1.,-.2},{1.64,.141},{2.64,-.06},{3.56,.03},{4.61,.22},{5.43,.12}});
    V target={x,0,z};
    camera(t,target,phi,el,roll,w,1.67f,.011+.047*(1-E(1.16,2.5,t)),target,w*1.8f,V{-1,-1.3f,1.6f});
    leaf(t,root);
}
