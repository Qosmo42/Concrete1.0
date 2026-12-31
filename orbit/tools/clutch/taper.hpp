// A truncated circular punch with a planar tip, inclined flank and
// cylindrical stem. The shaft is long enough to pass the detached courses.
// Contact projection uses distances to the three supporting surfaces. Each
// face contributes its contact area and moment before Coulomb return.
    void taper(Body& a){
        auto& seats=touch[a.id];
        auto& upper=seats.rigid[1];
        auto& lugs=seats.pins[1];
        V p=a.x;
        const double upperY=p.y+a.bounds.y;
        if(upperY<press||sq(p.x)+sq(p.z)>sq(die+15.37)){
            upper.clear();lugs.clear();return;
        }
        const double cs=1./sqrt(1.+taperSlope*taperSlope);
        const double sn=taperSlope*cs;
        double total=0.,arm=0.,couple=0.;
        V normalSum,mean;
        auto hit=[&](Seat& seat,V position,double fore,double pin,double k){
            const double height=position.y-press;
            if(height<=0.)return;
            const double rr=sq(position.x)+sq(position.z);
            if(rr>=sq(die))return;
            const double radius=sqrt(rr+1.e-18);
            const double oblique=cs*height-sn*(radius-tipRadius);
            if(oblique<=0.)return;
            const double side=die-radius;
            double depth=height;
            V n{0.,-1.,0.};
            if(oblique<depth){
                depth=oblique;
                n=V{position.x*sn/radius,-cs,position.z*sn/radius};
            }
            if(side<depth){
                depth=side;
                n=V{position.x/radius,0.,position.z/radius};
            }
            V rel=a.speed(position,fore,pin);rel.y-=velocity;
            const double vn=dot(rel,n);
            const double stiffness=k*kFace*1.43;
            // Smooth engagement of the damping force at the moving edge.
            double dissipate=bounce*sqrt(stiffness*mass)*(pin>0.?.14:.24)*sat(depth/.0097);
            const double f=recover(-vn)*stiffness*depth-dissipate*vn;
            if(f<=0.)return;
            a.add(n*f,position,fore,pin);
            forceTop-=n.y*f;
            peakTool=max(peakTool,depth);
            normalSum+=n*f;mean+=position*f;total+=f;arm+=fore*f;couple+=pin*f;
            Cue::hit(seat.sound,Die,a,-2,position,n,-vn,f,1./a.weight(position-a.x,n));
        };
        auto slide=[&](Seat& seat){
            if(total<=1.e-6){seat.clear();return;}
            const V n=normal(normalSum);
            V x=mean*(1./total);
            double u=arm/total,v=couple/total;
            V q=a.speed(x,u,v);q.y-=velocity;
            const double limit=traction*.244*total,k=kFace*.71,damp=.321*sqrt(k*mass);
            V resist=seat.friction(n,q-n*dot(q,n),limit,k*tangentRatio,damp);
            a.add(-resist,x,u,v);
            forceTop+=resist.y;
            a.torque-=seat.twist(n,a.w,5.24,limit,k*tangentRatio,damp*.315);
            normalSum=V{};mean=V{};total=arm=couple=0.;
        };
        V edges[3]={a.ax[0]*a.half.x,a.ax[1]*a.half.y,a.ax[2]*a.half.z};
        double upperBound=p.y+abs(edges[0].y)+abs(edges[1].y)+abs(edges[2].y);
        if(upperBound>press){
            // Vertices, quarter-edge samples and interiors cover the sleeve.
            // One quadrature site per lattice point across shared edges.
            constexpr int m=4;
            for(int i=-m;i<=m;i+=2)for(int j=-m;j<=m;j+=2){
                V mid=p+edges[0]*(i*.25)+edges[1]*(j*.25);
                if(mid.y+abs(edges[2].y)<press)continue;
                for(int l=-m;l<=m;l+=(abs(i)==m||abs(j)==m?2:2*m)){
                    V x=mid+edges[2]*(l*.25);
                    const int borders=(abs(i)==m)+(abs(j)==m)+(abs(l)==m);
                    hit(upper,x,j*.125-.083,-couplePin,borders>2?.153:borders==2?.093:.0667);
                }
            }
        }
        slide(upper);
        for(int j=0;j<4;j++){
            V top=a.stud(j);
            if(top.y+2.35<press)continue;
            V base=top-a.ax[1]*(peg-a.pin.d);
            for(int i=0;i<8;i++){
                V turn=a.ax[0]*(2.318*circle[i].x)+a.ax[2]*(2.318*circle[i].z);
                hit(lugs,top+turn,.417,.783,.0634);
                if(dot(a.ax[1],V{0.,1.,0.})<.73)hit(lugs,base+turn,.417,-couplePin,.0317);
            }
            hit(lugs,top,.417,.783,.051);
        }
        slide(lugs);
    }
