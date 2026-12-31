// Bound unresolved stretch between neighbouring material samples. Under
// strong torsion, two particles formerly in adjacent cells can slip apart
// faster than the adaptive APIC stencil can see them. A very compliant
// membrane stiffens when spacing approaches the support of the kernel.
// The correction is pairwise, in the current direction, so linear and
// angular impulse are conserved. No coupling across two different sticks.
struct Strand{int i,j;F limit2,ratio;};
vector<Strand> links;
F stiff=.76f;
double stretchLoss=0;
void meshLoad(ifstream& in){
    F stretch=2.63f;
    if(auto* s=getenv("LIMIT"))stretch=atof(s);
    if(auto* s=getenv("MESH"))stiff=atof(s);
    int m;in>>m;
    assert(m>0&&in.good());vector<Strand> pattern(m);
    for(auto& e:pattern)in>>e.i>>e.j;
    const int active=c.size/c.channels;
    links.reserve(size_t(c.channels)*m);
    for(int k=0;k<c.channels;k++){
        for(auto e:pattern){
            int i=k*active+e.i,j=k*active+e.j;
            U d=p[i].p-p[j].p;
            F len=std::min(stretch*norm(d),c.h*1.951f);
            links.push_back({i,j,len*len,p[j].volume/(p[i].volume+p[j].volume)});
        }
    }
    printf("material edges %zu stretch %.2f\n",links.size(),stretch);
}
void regularize(int pass){
    for(int k=0;k<int(links.size());k++){
        const auto& edge=links[pass&1?links.size()-1-k:k];
        Bead& a=p[edge.i];Bead& b=p[edge.j];
        U dir=b.p-a.p;
        F s=dot(dir,dir);
        if(s<=edge.limit2*.708f)continue;
        F inv=1.f/sqrtf(s);
        U n=dir*inv;
        F extension=dot(n,b.v-a.v);
        F d=(s-edge.limit2)*.5f*inv;
        if(d<=0&&extension<=0)continue;
        F fraction=sat((s/edge.limit2-.708f)*3.425f);
        F reduce=max(0.f,extension+min(50.f,max(0.f,d)*.29f/c.dt))*stiff*fraction;
        U dv=n*reduce;
        // A velocity correction is fed into the next material transfer.
        F ma=edge.ratio;
        F projected=c.dt*reduce;
        a.v+=ma*dv;b.v-=(1.f-ma)*dv;
        a.p+=n*(ma*projected);b.p-=n*((1.f-ma)*projected);
        stretchLoss+=max(0.f,ma*a.volume*reduce*(extension-.5f*reduce));
    }
}
