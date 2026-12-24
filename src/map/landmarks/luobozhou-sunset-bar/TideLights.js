// Project the pool, vault and bar lighting in the island's metre coordinates.
// The waterline should cut the steps at the same point seen from either side.
// Guide strips and arrows are in the finish itself, including on the seam.
export const tideLights = /* glsl */ `
 if(uShow>.5) {
   vec2 p=vCoast.xz;
   float y=vCoast.y, t=uClub.y, night=uClub.x;
   float up=smoothstep(.76,.95,inverseTransformDirection(normal,viewMatrix).y);
   float rim=1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
   float value=dot(diffuseColor.rgb,vec3(.26,.59,.15));
   float reach=1.-smoothstep(17.,34.,length(vViewPosition));
   vec3 moon=vec3(.07,.93,.86);
   vec3 violet=mix(iris,rose,.28);
   vec3 finish=outgoingLight*vec3(.165,.25,.44)+vec3(.006,.011,.034);
   vec3 guides=vec3(0.);
   if(p.y>60.){
     // Two approach bridges echo the colour of the arches on the pier.
     float edge=abs(abs(p.x)-5.8);
     vec3 tone=mix(rose,azure,step(0.,p.x));
     finish+=tone*(.018+.036*rim+.12*halo(edge-.94,6.));
     finish+=tone*up*trace(edge-.94,.024)*.6;
   } else if(p.y>26.85 || y<.24) {
     // The wash bends around the corner from the submerged tunnel to the pool.
     float deep=1.-smoothstep(-.38,.38,y);
     float under=1.-smoothstep(34.,36.,p.y);
     vec2 q=p+vec2(.48,.7)*y;
     vec2 wave=sin(q*3.95+1.36*sin(q.yx*2.5+t*vec2(.64,-.48))+t*vec2(-.51,.32));
     float seam=abs(wave.x+wave.y*.7);
     float caustic=halo(seam,6.4)*(.3+.7*wave.y*wave.y)*reach;
     float arch=halo(fract((p.y-32.)/.75)-.5,6.)*under;
     vec3 color=mix(azure,moon,.34+.29*wave.x);
     vec3 wet=outgoingLight*vec3(.126,.4,.65);
     wet+=color*(.012+.065*caustic+.02*rim+.072*arch+.09*halo(y+.29,3.))* (.45+value);
     wet+=iris*(.04+.08*caustic)*(.64+.36*cos(p.x*2.14));
     finish=mix(finish,wet,deep);
     // Curved slide and diving board have a pearl coat above the water.
     float high=smoothstep(.16,1.1,y);
     finish+=mix(violet,azure,.53+.46*sin(p.x*.48+p.y*.72))*
       (.021+.034*rim+.042*caustic+.046*up)*high*(.41+value);
     finish+=mix(iris,azure,.65)*(.032+.065*caustic)*halo(y-.27,3.5);
   } else {
     float room=smoothstep(20.65,22.,p.y);
     float face=halo(p.x+17.85,1.51)*room;
     float arch=halo(fract((p.y-21.41)/1.045+.5)-.5,6.)*room;
     float mark=halo(p.x+13.86,2.1)*halo(p.y-24.89,.61);
     vec3 wash=mix(iris,moon,.53+.33*sin(p.y*1.84));
     finish+=wash*(.018+rim*.045+.12*arch*halo(y-3.32,1.53))*(.22+value);
     finish+=violet*(.024*face+.052*room*halo(y-1.23,4.2))*(.38+value);
     finish+=moon*mark*(.012+.026*rim);
     // Spill from the three backlit bottle racks.
     float light=halo(fract((y-1.49)/.52+.5)-.5,6.);
     finish+=mix(azure,violet,.52)*light*halo(p.x+18.91,4.)*room*.32;
     if (up>.9 && abs(y-.2765)<.002) {
       vec2 tile=fract(p/vec2(1.35,1.045)+vec2(.56,.49));
       vec2 grout=min(tile,1.-tile);
       float gap=trace(min(grout.x,grout.y),.006);
       float line=abs(abs(p.x+14.935)-.675);
       float lane=smoothstep(9.37,9.72,p.y)*(1.-smoothstep(26.,26.48,p.y));
       float arrowX=abs(p.x+14.92);
       float arrowZ=fract((p.y-10.65+.21-arrowX*.87)/2.13+.5)-.5;
       float tip=trace(arrowZ,.016)*(1.-smoothstep(.246,.31,arrowX))*
          smoothstep(10.,10.25,p.y)*(1.-smoothstep(19.51,19.78,p.y));
       float motion=.5+.5*sin(p.y*2.1+t*1.96);
       vec3 side=mix(iris,azure,smoothstep(-15.18,-14.69,p.x));
       guides=lane*(side*trace(line,.022)*.83+(moon+.11)*tip*(.49+.31*motion));
       // Recessed guide channels, violet beneath the bar, reflected vault ribs.
       finish=vec3(.008,.016,.047)+.21*finish;
       finish+=side*lane*(.17*halo(line,11.)+.06*halo(line,3.2));
       finish+=mix(azure,violet,.28)*arch*(.09+.21*rim);
       finish+=moon*(.14*mark+.085*halo(p.y-26.85,1.08));
       finish+=violet*face*(.24+.23*rim);
       float stool=length(vec2(p.x+17.39,(fract((p.y-22.73)/1.3+.5)-.5)*1.3));
       finish*=1.-.83*halo(stool,4.)*room*(1.-smoothstep(25.59,26.,p.y));
       finish*=1.-.66*gap;
     }
   }
   outgoingLight=mix(outgoingLight,finish,night)+guides*(.46+.54*night);
 }
`;
