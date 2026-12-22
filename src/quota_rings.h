// Included by widget.cpp after its premultiplied Canvas definition.
// The two windows use separate arcs, both starting on the left.
static void DrawQuota(Canvas& target,int index,int left,int top,int diameter,const quota::Reading& reading){
    constexpr int samples=4;
    const int pad=std::max(2,diameter/6),cell=diameter+pad*2;
    left-=pad; top-=pad;
    const double unit=diameter/20.;
    const bool split=reading.windows()>1;
    double upper=reading.primary().left(),lower=reading.week.left()>=0?reading.week.left():reading.daily.left();
    if(reading.unlimited)upper=1.;
    bool stale=quota::ShowCacheDot() && reading.cached();
    for(int iy=0;iy<cell;iy++)for(int ix=0;ix<cell;ix++){
        double rr=0,gg=0,bb=0,aa=0;
        for(int sy=0;sy<samples;sy++)for(int sx=0;sx<samples;sx++){
            double x=(ix+(sx+.5)/samples)/unit-cell/(2*unit),y=(iy+(sy+.5)/samples)/unit-cell/(2*unit);
            double len=std::sqrt(x*x+y*y);
            Rgb color{248,250,254};
            int alpha=0;
            if(stale && (x-9)*(x-9)+(y+10)*(y+10)<3.5){
                color={255,177,65};alpha=255;
            }else if(std::abs(len-9.)<1.62){
                double deg=std::atan2(y,x)*57.295779513;
                if(deg<0)deg+=360;
                bool up=deg>=218 && deg<=322;
                bool down=deg<=202 || deg>=338;
                if(split&&!up&&!down)continue;
                double position=up?(deg-218)/104:(202-(deg>=338?deg-360:deg))/224;
                if(!split)position=std::fmod(deg+90,360.)/360.;
                double value=(!split||up)?upper:lower;
                if(std::abs(len-9.)>1.08){alpha=100;color={0,0,0};}
                else if(value>0&&position<=value){
                    alpha=255;
                    if(index==2)color={245,132,69};
                    if(!index){
                        double t=std::min(1.,std::abs(x)/10);
                        color=x<0?Rgb{int(203+52*t),int(119-25*t),int(255-138*t)}
                                 :Rgb{int(203-130*t),int(119+46*t),255};
                    }
                }else{
                    color=g_light?Rgb{66,69,80}:Rgb{174,182,197};
                    alpha=value<0?(((int)(deg/10))%2?45:160):98;
                }
            }else if(index==2 && len<4.6 && (len<1.7 || std::abs(std::sin(6*std::atan2(y,x)))<.59)){
                color={245,132,69};alpha=255;
            }else if(index==1 && std::abs(x)+std::abs(y)<3.8){
                color=g_light?Rgb{41,42,47}:Rgb{241,242,245};alpha=175;
            }else if(index==0 && std::sqrt(std::abs(x))+std::sqrt(std::abs(y))<2.35){
                color={int(191-10*x),143,255};alpha=255;
            }else continue;
            rr+=color.r*alpha;gg+=color.g*alpha;bb+=color.b*alpha;aa+=alpha;
        }
        if(aa>0)target.Blend(left+ix,top+iy,{int(rr/aa),int(gg/aa),int(bb/aa)},int(aa/(samples*samples)));
    }
}
