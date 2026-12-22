// Anti-aliased, open line icons in a 16-DIP box, matching the Fluent device glyphs.
static Mask AudioMask(int icon,int size){
    const int width=icon==3?MulDiv(size,12,16):size;
    Mask out{width,size,std::vector<BYTE>(width*size)};
    auto capsule=[](double x,double y,double ax,double ay,double bx,double by,double r){
        double u=bx-ax,v=by-ay;
        double t=std::clamp(((x-ax)*u+(y-ay)*v)/(u*u+v*v),0.,1.);
        return std::hypot(x-ax-u*t,y-ay-v*t)-r;
    };
    auto shape=[&](double x,double y){
        constexpr double pen=.54;
        if(icon==1){
            // Outline a single earbud in profile. Union before stroking keeps the neck open.
            double body=capsule(x,y,-1.25,4.6,1.35,4.6,3.6);
            double stem=capsule(x,y,3.43,5.45,4.8,13.45,1.41);
            double tip=capsule(x,y,-5.1,4.32,-5.1,6.33,1.18);
            double front=std::min(body,stem);
            return std::abs(std::min(front,tip))<pen ||
                   (std::abs(body)<.43 && x<-3.2 && tip<0) ||
                   capsule(x,y,.4,3.75,1.55,3.75,.52)<0;
        }
        if(icon==2){
            // One ear cuff viewed from the side: a driver, open bridge and oblong rear pad.
            double driver=std::hypot(x+3.7,y-4.36)-2.68;
            double pad=capsule(x,y,-1.93,12.98,1.27,12.05,2.10);
            double arc=std::hypot(x-.65,y-6.92)-5.8;
            bool bridge=(x>1.0||y<4.4)&&x>-3.2&&std::abs(arc)<pen;
            return std::abs(driver)<pen||std::abs(pad)<pen||(bridge&&driver>0&&pad>0);
        }
        // Upright cabinet with a small tweeter above a larger woofer.
        double dx=std::max(0.,std::abs(x)-3.35);
        double dy=std::max(0.,std::abs(y-8.)-5.35);
        bool cabinet=std::abs(std::hypot(dx,dy)-1.85)<pen;
        bool tweeter=std::hypot(x,y-4.25)<1.09;
        bool woofer=std::abs(std::hypot(x,y-10.05)-2.68)<pen;
        return cabinet||tweeter||woofer;
    };
    for(int y=0;y<size;y++)for(int x=0;x<width;x++){
        int n=0;
        for(int v=0;v<6;v++)for(int u=0;u<6;u++)
            n+=shape((x+(u+.5)/6-width*.5)*16/size,(y+(v+.5)/6)*16/size);
        out.a[y*width+x]=(BYTE)((n*255+18)/36);
    }
    return out;
}
static Mask DeviceMask(const WidgetItem& item,HFONT icons){
    if(item.audioIcon)return AudioMask(item.audioIcon,Px(16));
    return RenderMask(std::wstring(1,Glyph(item.kind,item.bluetooth)),icons,g_light);
}
