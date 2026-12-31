// Continue a virgin loading state under a short withdrawal of the same
// piston. The guide is disengaged and therefore does not unwind the wax.
// This solver owns its grid and witnesses; its iterations do not change
// the main load path.
void liftFrom(const Solve& baseState,ofstream& log,ofstream& paths){
    const auto& ref=baseState;
    c=ref.c;grip=ref.grip;stiff=ref.stiff;links=ref.links;
    p=ref.p;outer=ref.outer;triangles=ref.triangles;rest=ref.rest;
    correctionRate=ref.correctionRate;settle=ref.settle;
    dz=ref.dz;dy=ref.dy;ny=ref.ny;base=ref.base;
    cells.resize(dy*ny);q.reserve(165000);patches.resize(c.channels);
    float gap=ref.gaps[ref.frame];
    const int rounds=9;
    vector<F> displacement(outer.size()*3);
    for(int i=0;i<=rounds;i++){
        if(i){
            float a=.01404f*sq(float(i-1)),b=.01404f*sq(float(i));
            speed=(b-a)*c.hz;
            for(int j=0;j<c.sub;j++){
                y=gap+a+c.dt*j*speed;
                scatter();prepare();project();gather();
                if(stiff>0.f)regularize(window);
            }
            constrain();
            for(int k=0;k<int(outer.size());k++){
                U v=p[outer[k]].p-ref.p[outer[k]].p;
                for(int h=0;h<3;h++)displacement[k*3+h]=v[h];
            }
        }
        paths.write((char*)displacement.data(),sizeof(F)*displacement.size());
        log<<ref.frame<<" "<<i<<" "<<.01404*sq(float(i))<<" "<<down*c.gain*c.hz<<" "<<support*c.gain*c.hz<<"\n";
        down=support=0;
    }
}
void branch(){
    if(!releasePath.is_open()||frame<5||frame+1>=c.frames)return;
    if(gaps[frame-1]<=gaps[frame]+.00001f)return;
    if(frame!=5&&frame%15&&gaps[frame+1]<gaps[frame]-.00003f)return;
    Solve rebound;
    rebound.frame=frame;
    rebound.liftFrom(*this,releaseTrace,releasePath);
    releasePath.flush();releaseTrace.flush();
}
