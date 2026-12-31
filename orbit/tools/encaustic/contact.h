// Constraints are placed on the *actual* triangulated skins. Each witness
// samples two independent velocity fields with coincident interpolation
// stencils. Applying their transpose transfers equal and opposite impulses.
// Refit closest features once per contact window, advect barycentric points
// at the internal solver rate. Both orientations of a pair can contribute.
struct Witness{
    U normal{},weight{};
    int i=-1,j=-1,k=-1,l=-1;
    F best=1.e6;
};
struct Scatter{
    int a,b;
    F weight,l,r;
};
struct Constraint{
    U n{},wall{},slip{};
    F mass=0,drift=0,mu=0,push=0;
    int begin=0,end=0,left=0,right=-1;
    F x=0,z=0,total=0;
};
vector<Constraint> list;
vector<Witness> witness;
vector<Scatter> link;
vector<int> lookup,chain,live;
int window=0,period=6,sweeps=3;
F safety=.413f,pad=.007f;
inline U cross(U a,U b){
    return vec(a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]);
}
inline U closest(U a,U b,U v){
    F d1=dot(v,a),d2=dot(v,b);
    if(d1<=0&&d2<=0)return vec(1,0,0);
    F d3=dot(v-a,a),d4=dot(v-a,b);
    if(d3>=0&&d4<=d3)return vec(0,1,0);
    F vc=d1*d4-d3*d2;
    if(vc<=0&&d1>=0&&d3<=0){
        F f=d1/max(1.e-19f,d1-d3);
        return vec(1.f-f,f,0);
    }
    F d5=dot(v-b,a),d6=dot(v-b,b);
    if(d6>=0&&d5<=d6)return vec(0,0,1);
    F vb=d5*d2-d1*d6;
    if(vb<=0&&d2>=0&&d6<=0){
        F f=d2/max(1.e-19f,d2-d6);
        return vec(1.f-f,0,f);
    }
    F va=d3*d6-d5*d4;
    if(va<=0&&d4>=d3&&d5>=d6){
        F f=(d4-d3)/max(1.e-19f,(d4-d3)+(d5-d6));
        return vec(0,1.f-f,f);
    }
    return vec(va,vb,vc)/max(1.e-21f,va+vb+vc);
}
void detect(){
    if(lookup.empty()){
        lookup.resize(cells.size(),-1);chain.resize(c.size);
        live.reserve(c.nskin);
        witness.reserve(2*c.nskin);
        link.reserve(24*c.nskin);list.reserve(c.nskin);
        if(auto* a=getenv("PERIOD"))period=atoi(a);
        if(auto* a=getenv("ITERATE"))sweeps=atoi(a);
        if(auto* a=getenv("PAD"))pad=atof(a);
        if(auto* a=getenv("RANGE"))safety=atof(a);
    }
    for(int i:live)lookup[i]=-1;
    live.clear();witness.clear();
    for(int id:outer){
        U f=(p[id].p-base)*c.inv;
        int a=int(f[0])+int(f[1])*dy+int(f[2])*dz;
        if(lookup[a]<0)live.push_back(a);
        chain[id]=lookup[a];lookup[a]=id;
    }
    int n=c.nskin/c.channels;
    vector<int> seen(c.size,-1);
    for(int j=0;j<c.channels;j++){
        int* map=outer.data()+j*n;
        int start=(int)witness.size();
        for(auto tri:triangles){
            const int a=map[tri.i],b=map[tri.j],e=map[tri.k];
            U v=p[a].p,t=p[b].p,s=p[e].p;
            U edge=t-v,side=s-v,N=cross(edge,side);
            F magnitude=dot(N,N);
            if(magnitude<1.e-12f)continue;
            U l=__builtin_elementwise_min(v,__builtin_elementwise_min(t,s))-safety;
            U u=__builtin_elementwise_max(v,__builtin_elementwise_max(t,s))+safety;
            U A=(l-base)*c.inv,B=(u-base)*c.inv;
            for(int h=int(A[1]);h<=int(B[1]);h++)
            for(int k=int(A[2]);k<=int(B[2]);k++)
            for(int x=int(A[0]);x<=int(B[0]);x++){
                int cell=x+h*dy+k*dz;
                for(int i=lookup[cell];i>=0;i=chain[i]){
                    if(p[i].id==j)continue;
                    U q=p[i].p;
                    if(q[0]<l[0]||q[0]>u[0]||q[1]<l[1]||q[1]>u[1]||q[2]<l[2]||q[2]>u[2])continue;
                    U d=q-v;
                    F best=(seen[i]>=start?witness[seen[i]].best:safety*safety);
                    if(sq(dot(d,N))>best*magnitude)continue;
                    U weights=closest(edge,side,d);
                    U w=d-weights[1]*edge-weights[2]*side;
                    F gap=dot(w,w);
                    if(gap>=best)continue;
                    if(seen[i]<start){seen[i]=(int)witness.size();witness.emplace_back();}
                    // The normal of the contacted triangle is well defined
                    // even if the vertex has just passed to the inside.
                    U normal=N/sqrtf(magnitude);
                    if(gap>.0001f&&sq(dot(w,normal))>.16f*gap){
                        U tangent=w*copysignf(1.f/sqrtf(gap),dot(w,normal));
                        normal=unit(normal*.347f+tangent*.653f);
                    }
                    witness[seen[i]]={normal,weights,i,a,b,e,gap};
                }
            }
        }
    }
}

inline void connect(int i,int b,U x,U n,F gap,int top=0){
    if(gap>.081f)return;
    int a=p[i].id;
    Constraint u;
    u.n=n;u.left=a;u.right=b;u.begin=(int)link.size();
    u.wall=top?vec(omega*x[2],speed,-omega*x[0]):U{};
    u.x=x[0];u.z=x[2];
    u.mu=b<0?(top?grip:c.mu):c.slip;
    F goal=b<0?.002f:pad;
    u.drift=limit((goal-gap)*(gap<goal?.154f:.863f)/c.dt,-111.f,31.f);
    U r,w[3];
    int base=stencil(x,r,w);
    F total=0,inv=0;
    for(int j=0;j<3;j++)for(int k=0;k<3;k++){
        F t=w[j][1]*w[k][2];
        if(t<.002f)continue;
        for(int l=0;l<3;l++){
            F gain=w[l][0]*t;
            if(gain<.002f)continue;
            int slot=base+j*dy+k*dz+l;
            int sa=-1,sb=-1;
            for(int e=cells[slot].head;e>=0;e=q[e].prev){
                if(q[e].id==a)sa=e;
                if(q[e].id==b)sb=e;
            }
            if(sa<0||q[sa].mass<.0004f*c.dx)continue;
            if(b>=0&&(sb<0||q[sb].mass<.0004f*c.dx))continue;
            total+=gain;
            F left=gain*q[sa].inv,right=b<0?0:gain*q[sb].inv;
            inv+=gain*(left+right);
            link.push_back({sa,sb,gain,left,right});
        }
    }
    if(total<.31f){link.resize(u.begin);return;}
    u.end=(int)link.size();
    u.total=total;u.mass=1.f/inv;
    u.drift*=total;u.wall*=total;
    list.push_back(u);
}
void prepare(){
    list.clear();link.clear();
    for(auto& f:q){
        f.mass=f.v[3];
        if(f.mass<1.e-10f){f.v=U{};continue;}
        f.inv=1.f/f.mass;
        f.v*=f.inv;f.v[3]=0;
        f.v[1]-=c.dt*c.gravity;
    }
    if(window++%period==0)detect();
    for(auto& t:witness){
        U x=p[t.i].p;
        U z=t.weight[0]*p[t.j].p+t.weight[1]*p[t.k].p+t.weight[2]*p[t.l].p;
        F gap=dot(x-z,t.normal);
        if(gap>.081f)continue;
        connect(t.i,p[t.j].id,(x+z)*.5f,t.normal,gap);
    }
    for(int i:outer){
        U x=p[i].p;
        if(x[1]<.081f)connect(i,-1,x,vec(0,1,0),x[1]);
        if(x[1]>y-.081f){
            F r=norm(flat(x));
            if(r>c.die+.081f)continue;
            // Signed distance to the moving cylinder with a rounded lip.
            F lip=1.24f;
            F d=r-c.die+lip,h=y-x[1]+lip;
            F gap=min(max(d,h),0.f)+sqrtf(sq(max(0.f,d))+sq(max(0.f,h)))-lip;
            U n=vec(0,-1,0);
            if(d>0&&h>0)n=unit(n*h+flat(x)*(d/r));
            else if(d>h)n=flat(x)/r;
            connect(i,-1,x,n,gap,1);
        }
    }
}
inline void act(Constraint& q0,int step){
    auto& e=q0;
    U vel=-e.wall;
    for(int i=e.begin;i<e.end;i++){
        Scatter& s=link[i];
        vel+=s.weight*(s.b<0?q[s.a].v:q[s.a].v-q[s.b].v);
    }
    F v=dot(e.n,vel);
    F impulse=max(0.f,e.push+e.mass*(e.drift-v));
    if(impulse<=0&&e.push<=0)return;
    U slip=e.slip-(vel-e.n*v)*e.mass;
    F length=norm(slip);
    if(length>e.mu*impulse)slip*=e.mu*impulse/length;
    U push=e.n*(impulse-e.push)+slip-e.slip;
    e.push=impulse;e.slip=slip;
    for(int i=e.begin;i<e.end;i++){
        auto& s=link[i];
        q[s.a].v+=s.l*push;
        if(s.b>=0)q[s.b].v-=s.r*push;
    }
    F lost=max(0.f,-dot(push,vel)-.5f*dot(push,push)/e.mass);
    if(e.right<0){
        F load=push[1]*e.total;
        if(e.n[1]>.5f){support+=load;patches[e.left].base+=load;}
        else {torque+=e.total*(push[0]*e.z-e.x*push[2]);down-=load;patches[e.left].load-=load;}
        friction+=lost;patches[e.left].sliding+=lost;
    }else{
        patches[e.left].joint+=.5f*lost;
        patches[e.right].joint+=.5f*lost;
        loss+=lost;
    }
}
void project(){
    for(int k=0;k<sweeps;k++){
        if(k&1)for(int i=(int)list.size()-1;i>=0;--i)act(list[i],k);
        else for(auto& e:list)act(e,k);
    }
    for(auto& f:q){
        F s=dot(f.v,f.v);
        if(s>sq(578.f))f.v*=578.f/sqrtf(s);
    }
}
