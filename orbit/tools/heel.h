// Single axisymmetric degree of freedom of the base dome, in the
// instantaneous frame of the foot. The rim keeps its bearing circle.
// Forces are projections of the shell contacts on the aperture mode.
// Use the condensed incremental normal stiffness in the reduced solve,
// so that even a very short activation has a bounded displacement.
struct Heel {
    struct H {int id;double b;};
    H hit[nv];
    int count;
    double depression,permanent,force,work,rate;
    static constexpr double travel=6.08;
    static constexpr double stiffness=4930.;
    static constexpr double resistance=HEEL_YIELD;
    static constexpr double hard=68.;
    void push(int j,double t,double cos){
        double jac=(1.-t*t)*max(0.,cos);
        if(jac>1.e-7&&count<nv)hit[count++]={j,jac};
    }
    void yield(double dt){
        if(!count&&depression==permanent)return;
        double before=depression,u=0.,f=0.;
        double viscosity=2.7/dt;
        // Backward Euler, return mapping with isotropic hardening.
        // An unloading dome relaxes only to its permanent set.
        for(int pass=0;pass<5;pass++){
            double tangent=viscosity;
            f=0.;
            for(int i=0;i<count;i++){
                const auto &c=hit[i];
                const Near &p=tests[c.id];
                double h=p.gap+p.n.dot(change(p))+u*c.b;
                if(h<0.){
                    double k=317.*6.5*c.b;
                    f-=h*k;tangent+=k*c.b;
                }
            }
            double elasticity=stiffness*(before+u-permanent);
            double cap=resistance+hard*permanent;
            double slope=elasticity>cap?stiffness*hard/(stiffness+hard):stiffness;
            double restoring=elasticity>cap?cap+slope*(elasticity-cap)/stiffness:elasticity;
            double correction=(f-restoring-viscosity*u)/(tangent+slope);
            u=limit(u+correction,max(permanent-before,-dt*114.),min(travel-before,dt*267.));
            if(mag(correction)<1.e-8)break;
        }
        for(int i=0;i<count;i++)tests[hit[i].id].gap+=u*hit[i].b;
        force=f;depression=before+u;rate=u/dt;
        double p=max(permanent,(stiffness*depression-resistance)/(stiffness+hard));
        work+=(p-permanent)*(resistance+.5*(p+permanent)*hard);
        permanent=p;
    }
};
static Heel heel;
