"""Extra energy when a foil cell begins to undergo severe in-plane collapse.
Area stretch s >= .845 stays on the ordinary plane-stress model.
Below .845 we activate a smooth compression barrier with a bounded
positive tangent on the last few percent. Applies in a private solve only.
"""
def compression(source,penalty,cap):
    if not penalty:return source
    marker='double k=t.volume*13100.,C=t.metric-.902;'
    assert marker in source
    src=source.replace('(k*C);','(restoring);').replace('membrane+=.5*k*C*C;','membrane+=energy;')
    return src.replace(marker,marker+"""
        double restoring=k*C,energy=.5*k*C*C;
        if(t.metric<.845){
            const double d=.845-%s,modulus=t.volume*%s;
            const double r=(.845-t.metric)/d;
            const double x=min(.912,r),q=1.-x,h=r-x;
            const double f=x*x/q,g=(1.-q*q)/(q*q);
            energy+=modulus*d*d*(-__builtin_log(q)-x-.5*x*x+f*h+.5*g*h*h);
            restoring-=modulus*d*(f+h*g);
            k+=modulus*g;
        }"""%(repr(float(cap)),repr(float(penalty))))

def foot(source,name,threshold):
    if not threshold:return source
    from pathlib import Path
    def edit(old,new):
        nonlocal source
        assert old in source,old
        source=source.replace(old,new)
    if name=='can-self.h':
        geometry=(Path(__file__).with_name('heel.h')).read_text().replace('HEEL_YIELD',repr(float(threshold)))
        edit('inline void ends(int i,int s){',geometry+'\ninline void ends(int i,int s){')
        edit('inner+=6.36*(1.-t*t);','inner+=(6.36-heel.depression)*(1.-t*t);')
        edit('slope=-12.72*t/23.83;','slope=(-12.72+2.*heel.depression)*t/23.83;')
        edit('nCap++;','if(!s)heel.push(nt-1,limit(r/23.83),axis.dot(n));nCap++;')
        edit('nc=nt=nVF','heel.count=0;nc=nt=nVF')
    if name=='can.cpp':
        edit('self::guard();','self::heel.yield(step);self::guard();')
        edit('probes[0]=forceTop;',"""probes[73]=self::heel.depression;probes[74]=self::heel.force;
    probes[75]=self::heel.work;probes[76]=self::heel.rate;probes[77]=self::heel.permanent;
    probes[0]=forceTop;""")
    return source

def confined(source,ratio):
    """Area constraint at a fold. A solid foil cannot contract indefinitely.
    Alternate contact with an in-plane area condition. The generalized
    masses of the rigid rings are decoupled from this local correction.
    """
    if not ratio:return source
    assert .61<ratio<.90
    code="""
inline double confined(){
    double err=0.;
    if(gap>23.)return 0.;
    for(const auto &f:face){
        if(f.metric>.913)continue;
        const int *idx=f.id;
        V x[3];for(int j=0;j<3;j++)x[j]=node[idx[j]].x+du[idx[j]];
        V e=x[1]-x[0],g=x[2]-x[0];
        double inv=.5/f.area;
        V a=e.cross(g)*inv;
        double J2=a.norm2();
        constexpr double floor=%s;
        if(J2>=floor*floor)continue;
        double J=root(J2);
        if(J<1.e-8){failure=14;break;}
        V n=a/J;
        V r=g.cross(n)*inv,s=n.cross(e)*inv,G[]={-r-s,r,s};
        double w[3],den=0.;
        for(int j=0;j<3;j++){
            int i=idx[j];
            w[j]=i>=sectors&&i<rows*sectors?1./node[i].mass:0.;
            den+=w[j]*G[j].norm2();
        }
        double correction=.78*(floor-J)/max(1.e-9,den);
        for(int j=0;j<3;j++)du[idx[j]]+=G[j]*(correction*w[j]);
        err=max(err,(floor-J)*root(f.area));
    }
    return err;
}
"""%repr(float(ratio))
    return source.replace("inline void guard(){",code+"inline void guard(){").replace(
        "for(int pass=0;pass<5;pass++){\n        double low=0.;",
        "for(int pass=0;pass<(gap<15.?10:5);pass++){\n        double low=confined();")
