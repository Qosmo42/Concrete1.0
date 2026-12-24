"""BuildSense: blueprint, physics checks, material and cost planning for small hardware builds.
Layout and maths are plain code. The AI only reads requests and explains. Values are typical estimates."""
import io, json, math, os, re, urllib.request, urllib.error
import streamlit as st
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Rectangle, Circle
from builds import LAYOUT, WIRES, NOTES
import mechanics

def P(w,d,h,g,inr,watt=0.0,zone="mid",torque=0.0): return dict(w=w,d=d,h=h,g=g,inr=inr,watt=watt,zone=zone,tq=torque)
PARTS = {  # mm, grams, Rs, watts, preferred zone, torque Nm
 "ESP32 DevKit":P(55,28,12,10,450,0.6,"rear"), "Arduino Nano":P(45,18,12,7,300,0.3), "Arduino Uno":P(69,54,15,25,550,0.4),
 "IR sensor array":P(70,20,10,12,350,0.3,"front"), "HC-SR04 ultrasonic":P(45,20,15,9,80,0.1,"front"), "MPU6050 IMU":P(21,16,4,3,150,0.02),
 "N20 gear motor":P(36,12,10,12,180,1.0,"side",0.06), "BO gear motor":P(70,22,22,30,90,1.5,"side",0.08),
 "TB6612 motor driver":P(22,22,6,3,180,0.3), "L298N motor driver":P(43,43,27,30,180,2.5),
 "MG996R servo":P(40,20,40,55,300,1.2,"corner",0.9), "SG90 servo":P(23,12,29,9,120,0.5,"corner",0.17),
 "PCA9685 servo driver":P(62,26,10,10,300,0.2), "Buck converter (5A)":P(60,36,18,30,250,1.5),
 "Brushless motor 2207":P(28,28,30,32,900,0,"corner"), "4-in-1 ESC":P(36,36,8,15,2800,1.0), "Flight controller":P(36,36,8,8,2500,0.5),
 "UBEC 6V 20A":P(60,28,18,60,1800,3.0),
 "RC receiver":P(22,13,5,3,900,0.2,"rear"),
 "LiPo 2S 450mAh":P(55,30,12,30,550), "LiPo 2S 2200mAh":P(105,35,18,120,1500), "LiPo 4S 1500mAh":P(75,36,35,180,2500)}
WH = {"LiPo 2S 450mAh":3.3,"LiPo 2S 2200mAh":16.3,"LiPo 4S 1500mAh":22.2}
def M(rho,E,G,s,tau,inr,tmax,how,setup): return dict(rho=rho,E=E,G=G,s=s,tau=tau,inr=inr,tmax=tmax,how=how,setup=setup)
MATS = {  # g/cm3, E GPa, G GPa, bending strength MPa, shear strength MPa, Rs/kg, max C, process, setup Rs
 "PLA":M(1.24,3,1.1,40,25,1200,50,"3D print",0), "PETG":M(1.27,2.1,0.8,40,25,1400,65,"3D print",0),
 "ABS":M(1.05,2.1,0.8,35,22,1300,80,"3D print",0), "Acrylic":M(1.18,3,1.1,40,25,400,60,"Laser cut",150),
 "Plywood":M(0.6,6,0.6,25,6,150,60,"Laser cut",150), "Aluminium 5052":M(2.68,70,26,150,90,500,120,"CNC / hand cut",400),
 "Carbon fibre plate":M(1.6,50,5,300,60,6000,100,"CNC cut",600)}
PROJECTS = {
 "Line follower (LFR)":dict(kind="wheeled",L=160,W=140,shock=4,wheel=22,parts={"Arduino Nano":1,"IR sensor array":1,"N20 gear motor":2,"TB6612 motor driver":1,"LiPo 2S 450mAh":1}),
 "Robot dog":dict(kind="legged",L=160,W=280,shock=4,wheel=0,parts={"MG996R servo":12,"ESP32 DevKit":1,"PCA9685 servo driver":1,"MPU6050 IMU":1,"Buck converter (5A)":1,"UBEC 6V 20A":1,"LiPo 2S 2200mAh":1}),
 "Quadcopter drone":dict(kind="drone",L=240,W=240,shock=8,wheel=0,parts={"Brushless motor 2207":4,"4-in-1 ESC":1,"Flight controller":1,"RC receiver":1,"LiPo 4S 1500mAh":1}),
}
KINDS = {"wheeled":"Wheeled robot","legged":"Legged robot","drone":"Drone","box":"Stationary box"}
TERMS = {"Load":"Any force pushing or pulling on your part.","g-load (shock)":"A bump multiplies weight. 4 g means it briefly feels 4 times heavier.",
 "Stress":"Force spread over area inside the material (MPa).","Bending":"The middle of a plate or the tip of an arm moves under load.",
 "Deflection":"How many mm it bends.","Shear":"Two layers pushed sideways past each other, like scissors. Screws fail this way.",
 "Torsion":"Twisting. A motor or propeller tries to rotate its own mount.","Torque":"Turning strength, in newton-metres (Nm).",
 "Safety factor":"Strength divided by actual stress. 2 means twice as strong as needed.","Centre of gravity":"The balance point. Keep it near the middle and low.",
 "Thrust-to-weight":"Total motor push divided by weight. A drone needs about 2 or more.","FDM":"Ordinary 3D printing, layer by layer."}
g = 9.81

def layout(counts,L,W):
    items=[n for n,c in counts.items() for _ in range(c)]
    order={"corner":0,"side":1,"front":2,"mid":4,"rear":5}
    items.sort(key=lambda n:(order.get(PARTS[n]["zone"],4) if not n.startswith("LiPo") else 3, -PARTS[n]["w"]*PARTS[n]["d"]))
    placed,failed,seen=[],[],{}
    for n in items:
        p=PARTS[n]; w,d=p["w"],p["d"]; k=seen.get(p["zone"],0); seen[p["zone"]]=k+1
        cx,cy=(L-w)/2,(W-d)/2; z=p["zone"]
        tx,ty={"front":(cx,W-d-4),"rear":(cx,4),"side":(4 if k%2==0 else L-w-4,cy*0.6),
               "corner":(4 if k%2==0 else L-w-4, 4 if (k//2)%2==0 else W-d-4),"mid":(cx,cy)}[z]
        best=None
        for x in [tx]+list(range(4,int(L-w-3),3)):
            for y in [ty]+list(range(4,int(W-d-3),3)):
                if x<0 or y<0 or x+w>L or y+d>W: continue
                if any(x<q["x"]+q["w"]+3 and q["x"]<x+w+3 and y<q["y"]+q["d"]+3 and q["y"]<y+d+3 for q in placed): continue
                s=math.hypot(x-tx,y-ty)
                if best is None or s<best[0]: best=(s,x,y)
        if best: placed.append(dict(n=n,x=best[1],y=best[2],w=w,d=d,h=p["h"]))
        else: failed.append(n)
    return placed,failed

def analyse(cfg,mat,t):
    m=MATS[mat]; c=cfg["parts"]; L,W,kind=cfg["L"],cfg["W"],cfg["kind"]
    area=(100*100+4*L*0.5*18) if kind=="drone" else L*W
    plate=area*t*m["rho"]/1000*(0.6 if m["how"]=="3D print" else 1)
    parts_g=sum(PARTS[n]["g"]*q for n,q in c.items())
    mass=(parts_g+plate)*1.12/1000; wt=mass*g; rows=[]
    def add(name,value,limit,ok,meaning,fix): rows.append(dict(name=name,value=value,limit=limit,ok=ok,meaning=meaning,fix=fix))
    E,G=m["E"]*1000,m["G"]*1000
    if kind=="drone":
        span=max(math.hypot(L,W)/2-55,40); b=18; F=8.0*1.5
        sig=6*F*span/(b*t*t); dfl=F*span**3/(3*E*b*t**3/12); T=0.12*1000
        tau=T*(3+1.8*t/b)/(b*t*t); tw=math.degrees(T*span/(0.3*G*b*t**3))
        add("Arm bending safety factor",f"{m['s']/sig:.1f}","2 or more",m["s"]/sig>=2,"Each arm is a diving board with the motor pushing up at the tip.","Thicker or wider arm, or stronger material.")
        add("Arm tip deflection",f"{dfl:.1f} mm",f"under {span/50:.1f} mm",dfl<=span/50,"Floppy arms cause shaking and poor control.","Add thickness; it helps far more than width.")
        add("Arm torsion (twist)",f"{tw:.1f} deg, {tau:.1f} MPa","under 3 deg",tw<=3 and m["tau"]/tau>=2,"Propeller torque twists the arm.","Thicker arm or shorter arm.")
    else:
        span=max(L,W)*0.75; F=wt*cfg["shock"]; b=min(L,W)*0.8
        sig=1.5*F*span/(b*t*t); dfl=F*span**3/(48*E*b*t**3/12)
        add("Base bending safety factor",f"{m['s']/sig:.1f}","2 or more",m["s"]/sig>=2,"The base sags between its supports when the robot takes a bump.","Thicker base or stronger material.")
        add("Base deflection",f"{dfl:.2f} mm",f"under {span/150:.1f} mm",dfl<=span/150,"Too much sag misaligns sensors and motors.","Thicker base, or add a rib along the length.")
    heavy=max(c,key=lambda n:PARTS[n]["g"]); Fs=PARTS[heavy]["g"]/1000*g*cfg["shock"]
    shear=Fs/(2*math.pi*1.25**2); bear=Fs/(2*3*t); sf=min(m["tau"]/bear,200/shear)
    add("Screw shear safety factor",f"{sf:.0f}","3 or more",sf>=3,f"Two M3 screws hold the heaviest part ({heavy}) during a hit.","Use more screws or washers.")
    tq=max(PARTS[n]["tq"] for n in c)
    if tq:
        f=tq*1000/20; sf=m["tau"]/(f/(3*t))
        add("Motor mount twist safety factor",f"{sf:.0f}","3 or more",sf>=3,"The motor's torque tries to twist its screws out of the plate.","Spread the two screws further apart.")
    batt=sum(WH.get(n,0)*q for n,q in c.items()); watt=sum(PARTS[n]["watt"]*q for n,q in c.items())
    if kind=="wheeled" and tq:
        r=cfg["wheel"]/1000; n=sum(q for k,q in c.items() if PARTS[k]["zone"]=="side")
        need=mass*(1.0+g*0.17+g*0.03)*r/max(n,1)
        add("Drive torque margin",f"{tq/need:.1f}x","2x or more",tq/need>=2,f"Each wheel needs {need*1000:.0f} mNm to speed up on a 10 degree slope.","Smaller wheels, higher gear ratio or less weight.")
    if kind=="legged":
        need=wt/2*0.05; sf=tq/need
        add("Leg servo torque margin",f"{sf:.1f}x","2.5x or more",sf>=2.5,f"Walking on two legs, each knee needs about {need:.2f} Nm.","Shorter legs, lighter body or stronger servos.")
    if kind=="drone":
        thrust=8.0*c.get("Brushless motor 2207",0); twr=thrust/wt; watt=mass*170
        add("Thrust-to-weight",f"{twr:.1f}","2 or more",twr>=2,"Assumes about 8 N per motor with 5 inch propellers; check your motor's thrust table.","Cut weight or use stronger motors.")
        gap=min(L,W)-28
        add("Propeller clearance",f"{gap-127:.0f} mm","5 mm or more",gap>=132,"Neighbouring 5 inch propellers must not touch.","Increase frame size.")
    elif watt>0:
        temp=35+watt*0.4/(6*2*(L*W+(L+W)*60)/1e6)
        add("Air temperature if enclosed",f"{temp:.0f} C",f"under {m['tmax']} C",temp<m["tmax"],"Electronics warm the air in a closed cover (35 C room).","Add vent slots or pick ABS or aluminium.")
    run=batt*0.8/watt*60 if watt and batt else 0
    cost=dict(Components=sum(PARTS[n]["inr"]*q for n,q in c.items()),Material=round(area*t*m["rho"]/1e6*m["inr"]*1.4),
              Process=m["setup"],Hardware_and_wires=300 if kind=="box" else 500)
    if kind=="drone": cost["Propellers"]=300
    return dict(mat=mat,t=t,mass=mass*1000,checks=rows,ok=all(r["ok"] for r in rows),cost=cost,total=sum(cost.values()),run=run,force=F,span=span,sigma=sig,defl=dfl,plate=plate)

def options(cfg):
    out=[]
    for mat in MATS:
        ts=[2,3,4,5,6]
        out.append(next((r for r in (analyse(cfg,mat,t) for t in ts) if r["ok"]),analyse(cfg,mat,6)))
    return sorted(out,key=lambda r:(not r["ok"],r["total"],r["mass"]))

def holes(p):
    if "holes" in p: return p["holes"]
    i=min(3,p["w"]/5,p["d"]/5)
    return [(p["x"]+i,p["y"]+i),(p["x"]+p["w"]-i,p["y"]+p["d"]-i)]

def dim(ax,a,b,text,v=False):
    ax.annotate("",xy=b,xytext=a,arrowprops=dict(arrowstyle="<->",lw=.8,color="#123"))
    ax.text((a[0]+b[0])/2,(a[1]+b[1])/2,text,fontsize=8,ha="center",va="center",rotation=90 if v else 0,backgroundcolor="white")

def outline(ax,cfg,placed):
    L,W=cfg["L"],cfg["W"]
    if cfg["kind"]=="drone":
        for p in placed:
            if p["n"].startswith("Brushless"):
                cx,cy=p["x"]+14,p["y"]+14
                ax.plot([L/2,cx],[W/2,cy],color="#999",lw=7,zorder=0); ax.add_patch(Circle((cx,cy),63.5,fill=False,ls=":",ec="#888"))
        ax.add_patch(Rectangle((L/2-50,W/2-50),100,100,fill=False,lw=1.5))
    else: ax.add_patch(Rectangle((0,0),L,W,fill=False,lw=2))

def blueprint(cfg,placed,r,name):
    L,W=cfg["L"],cfg["W"]; H=max(p["h"] for p in placed)
    fig=plt.figure(figsize=(14,10)); gs=fig.add_gridspec(2,2,width_ratios=[2,1],height_ratios=[3,1])
    top,tab,front,info=[fig.add_subplot(gs[i,j]) for i,j in ((0,0),(0,1),(1,0),(1,1))]
    outline(top,cfg,placed)
    for i,p in enumerate(placed,1):
        top.add_patch(Rectangle((p["x"],p["y"]),p["w"],p["d"],fill=False,ec="#135",lw=1,ls="--" if p.get("under") else "-"))
        top.text(*p.get("label",(p["x"]+p["w"]/2,p["y"]+p["d"]/2)),str(i),ha="center",va="center",fontsize=9,weight="bold")
        for hx,hy in holes(p): top.plot(hx,hy,"+",color="red",ms=6)
        front.add_patch(Rectangle((p["x"],r["t"]),p["w"],p["h"],fill=False,ec="#135",lw=.7))
    if name.startswith("Line"):
        for x in (-11,L+1): top.add_patch(Rectangle((x,14),10,44,fc="#444"))
    dim(top,(0,-14),(L,-14),f"{L} mm"); dim(top,(-22,0),(-22,W),f"{W} mm",True)
    top.set_title("TOP VIEW (front of robot is up; red + = drill holes; 0,0 = bottom left)",fontsize=9)
    front.add_patch(Rectangle((0,0),L,r["t"],fc="#888"))
    dim(front,(-14,0),(-14,H+r["t"]),f"{H+r['t']}",True); front.set_title("FRONT VIEW (heights)",fontsize=9)
    for a,y0,y1 in ((top,-25,W+10),(front,-5,H+12)):
        a.set_xlim(-30,L+10); a.set_ylim(y0,y1); a.set_aspect("equal"); a.axis("off")
        if cfg["kind"]=="drone" and a is top: a.set_xlim(-75,L+75); a.set_ylim(-75,W+75)
    tab.axis("off"); tab.set_title("PART LIST (x, y of lower-left corner, mm)",fontsize=9)
    tab.table(cellText=[[i,p["n"],f"{p['x']:.0f}, {p['y']:.0f}",f"{p['w']}x{p['d']}x{p['h']}"] for i,p in enumerate(placed,1)],
              colLabels=["#","Part","x, y","Size"],colWidths=[.08,.52,.18,.22],loc="upper center").set_fontsize(8)
    info.axis("off"); info.text(0,.9,f"BuildSense drawing\n{name}\nMaterial: {r['mat']}, {r['t']} mm\nProcess: {MATS[r['mat']]['how']}\nHoles: 3.2 mm (M3); confirm on the real part\nTotal mass: {r['mass']:.0f} g\nUnits: mm. First-pass design.",va="top",fontsize=10,bbox=dict(fill=False))
    fig.tight_layout(); return fig

def template(cfg,placed):
    L,W=cfg["L"],cfg["W"]; pad=75 if cfg["kind"]=="drone" else 10
    fig=plt.figure(figsize=((L+2*pad)/25.4,(W+2*pad)/25.4)); ax=fig.add_axes([0,0,1,1]); ax.set_xlim(-pad,L+pad); ax.set_ylim(-pad,W+pad); ax.axis("off")
    outline(ax,cfg,placed)
    for i,p in enumerate(placed,1):
        for hx,hy in holes(p): ax.add_patch(Circle((hx,hy),1.6,fill=False,lw=.5))
        ax.text(p["x"]+p["w"]/2,p["y"]+p["d"]/2,str(i),fontsize=7,ha="center")
    ax.plot([0,50],[-6,-6],"k"); ax.text(25,-9,"check: this line must measure 50 mm",fontsize=6,ha="center")
    return fig

def wiring(cfg,placed,wires):
    fig,ax=plt.subplots(figsize=(8,8)); outline(ax,cfg,placed)
    for i,p in enumerate(placed,1):
        ax.add_patch(Rectangle((p["x"],p["y"]),p["w"],p["d"],fill=False,ec="#777"))
        ax.text(*p.get("label",(p["x"]+p["w"]/2,p["y"]+p["d"]/2)),str(i),fontsize=10,weight="bold",ha="center")
    col={"Power":"red","Signal":"blue","Motor":"green"}
    for k,(a,b,kind,_) in enumerate(wires):
        (x1,y1),(x2,y2)=[(placed[j]["x"]+placed[j]["w"]/2,placed[j]["y"]+placed[j]["d"]/2) for j in (a,b)]
        o=(k%5-2)*2.5; ax.plot([x1+o,x1+o,x2],[y1,y2+o,y2+o],color=col[kind],lw=1.6,alpha=.75)
    ax.set_title("Wire routes: red power, blue signal, green motor"); ax.set_aspect("equal"); ax.autoscale_view(); ax.axis("off"); return fig

def leg():
    fig,ax=plt.subplots(figsize=(5,6)); hip,knee,foot=(0,113),(-30,61),(0,0)
    ax.plot(*zip(hip,knee,foot),lw=8,color="#678",marker="o",mfc="white",ms=14)
    for (x,y),t in ((hip,"Thigh servo (hip)"),(knee,"Knee servo"),(foot,"Rubber foot")): ax.text(x+8,y,t,va="center")
    ax.text(-52,88,"Thigh 60 mm"); ax.text(-45,28,"Shin 68 mm"); ax.plot([-60,60],[-4,-4],"k")
    ax.set_title("One leg, side view (make 4)"); ax.set_aspect("equal"); ax.set_xlim(-65,75); ax.set_ylim(-10,128); ax.axis("off"); return fig

def save(fig,fmt):
    b=io.BytesIO(); fig.savefig(b,format=fmt,dpi=160); return b.getvalue()

def saved_key():
    path=os.path.join(os.path.dirname(os.path.abspath(__file__)),"openrouter_key.txt")
    try:
        with open(path,encoding="utf-8-sig") as f: return f.read().strip()
    except OSError: return os.environ.get("OPENROUTER_API_KEY","")

def ask_ai(prompt,key,model):
    body=json.dumps({"model":model,"messages":[{"role":"user","content":prompt}]}).encode()
    req=urllib.request.Request("https://openrouter.ai/api/v1/chat/completions",data=body,
        headers={"Content-Type":"application/json","Authorization":"Bearer "+key.strip()})
    try:
        with urllib.request.urlopen(req,timeout=60) as res: d=json.load(res)
    except urllib.error.HTTPError as e: raise RuntimeError(f"OpenRouter error {e.code}: {e.read().decode(errors='ignore')[:150]}")
    text=((d.get("choices") or [{}])[0].get("message") or {}).get("content")
    if not text: raise RuntimeError("The AI returned no answer. Try again.")
    return text

TRIGGERS={"Line follower (LFR)":r"\b(lfr|line[\s-]*follow\w*)","Robot dog":r"\b(dog|dogbot|robodog|quadruped)\b",
          "Quadcopter drone":r"\b(drones?|quadcopter|quad[\s-]copter)\b"}

def custom(kind="box",parts=None,L=220,W=160):
    ss=st.session_state; ss.project="Custom build"; ss.kind=kind; ss.L=L; ss.W=W; ss.shock=4; ss.wheel=30
    for n in PARTS: ss["q_"+n]=(parts or {}).get(n,0)

def read_request():
    ss=st.session_state; text=ss.desc
    hit=next((n for n,pat in TRIGGERS.items() if re.search(pat,text.lower())),None)
    if hit: ss.project=hit; load(); ss.msg="Your plan is ready. Adjust anything in the sidebar."; return
    try:
        if not ss.key: raise ValueError("Add a OpenRouter API key under AI settings.")
        d=json.loads(re.search(r"\{.*\}",ask_ai('Extract a hardware build. Return ONLY JSON {"kind":"wheeled|legged|drone|box","parts":{name:count},"length_mm":n,"width_mm":n}. Allowed names: '
                            f"{list(PARTS)}. Request: {text}",ss.key,ss.model),re.S).group())
        parts={k:max(0,min(int(v),16)) for k,v in d["parts"].items() if k in PARTS}
        if not parts: raise ValueError("No known parts found.")
        custom(d.get("kind") if d.get("kind") in KINDS else "box",parts,
               max(80,min(int(d.get("length_mm") or 220),500)),max(60,min(int(d.get("width_mm") or 160),400)))
        ss.msg="Parts filled in from your description. Check the counts in the sidebar."
    except Exception as e:
        custom(); ss.msg=f"AI couldn't read that, so pick your components in the sidebar. ({str(e)[:140]})"

def reset():
    st.session_state.project=None; st.session_state.msg=""

def load():
    ss=st.session_state; c=PROJECTS.get(ss.project)
    if not c: return
    for n in PARTS: ss["q_"+n]=c["parts"].get(n,0)
    for k in ("kind","L","W","shock"): ss[k]=c[k]
    ss["wheel"]=c["wheel"] or 30

st.set_page_config(page_title="BuildSense",page_icon="📐",layout="wide")
ss=st.session_state
if "project" not in ss:
    ss.project=None; ss.key=saved_key(); ss.model="openrouter/free"
def ai_settings():
    with st.expander("AI settings"):
        st.text_input("OpenRouter API key",type="password",key="key"); st.text_input("Model",key="model")

if not ss.project:
    _,mid,_=st.columns([1,3,1])
    with mid:
        st.title("📐 BuildSense")
        st.subheader("What do you want to build?")
        with st.container():
            st.chat_input("Describe it in English or Hinglish",key="desc",on_submit=read_request)
        for col,(head,body) in zip(st.columns(3),[("1. Describe","Say what you're making in your own words."),
                ("2. Check","See forces, materials and cost in plain English."),("3. Build","Download the drawing and follow the steps.")]):
            with col.container(border=True): st.markdown(f"**{head}**"); st.caption(body)
    with st.sidebar: ai_settings()
    st.stop()

with st.sidebar:
    st.button("← New project",on_click=reset,use_container_width=True)
    st.header("Adjust your build")
    st.selectbox("Type",list(KINDS),format_func=KINDS.get,key="kind")
    st.number_input("Length (mm)",80,500,key="L"); st.number_input("Width (mm)",60,400,key="W")
    st.slider("How hard are the hits? (g)",1,10,key="shock",help=TERMS["g-load (shock)"])
    if ss.kind=="wheeled": st.number_input("Wheel radius (mm)",10,100,key="wheel")
    with st.expander("Components",expanded=ss.project=="Custom build"):
        for n in PARTS: st.number_input(n,0,16,key="q_"+n)
    ai_settings()

st.title(ss.project if ss.project!="Custom build" else "Your build")
if ss.get("msg"): st.caption(ss.msg)
cfg=dict(kind=ss.kind,L=ss.L,W=ss.W,shock=ss.shock,wheel=ss.get("wheel",30),parts={n:ss["q_"+n] for n in PARTS if ss["q_"+n]})
if not cfg["parts"]: st.warning("Add components in the sidebar."); st.stop()
ref=PROJECTS.get(ss.project)
designed=bool(ref) and all(cfg[k]==ref[k] for k in ("parts","L","W","kind"))
placed,failed=(LAYOUT[ss.project],[]) if designed else layout(cfg["parts"],cfg["L"],cfg["W"])
if failed: st.error("Not enough room for: "+", ".join(failed)+". Increase length or width."); st.stop()
if cfg["kind"]=="drone": st.warning("Drones can injure. Test with propellers off, have an experienced flyer check the build and follow DGCA drone rules.")
opts=options(cfg)
names=[o["mat"] for o in opts]
left,right=st.columns(2)
mat=left.selectbox("Material (best value listed first)",names)
r=opts[names.index(mat)]
th=right.select_slider("Plate thickness (mm)",["Auto",2,3,4,5,6])
if th!="Auto": r=analyse(cfg,mat,th)
bad=[k["name"] for k in r["checks"] if not k["ok"]]
if bad: st.error("Needs attention: "+", ".join(bad)+". See Physics checks for fixes.")
else: st.success("This design passes all checks.")
a,b,c,d=st.columns(4)
a.metric("Total cost",f"Rs {r['total']:,}"); b.metric("Weight",f"{r['mass']:.0f} g"); c.metric("Thickness",f"{r['t']} mm")
d.metric("Checks passed",f"{sum(x['ok'] for x in r['checks'])}/{len(r['checks'])}")
t1,tm,t2,t3,tw,t4,t5=st.tabs(["Blueprint","Forces and efficiency","Physics checks","Materials and cost","Wiring","Build guide","Ask and learn"])
with tm:
    mechanics.show(cfg,r,opts,MATS,analyse)
with t1:
    fig=blueprint(cfg,placed,r,ss.project); st.pyplot(fig)
    x,y=st.columns(2)
    x.download_button("Download drawing (PDF)",save(fig,"pdf"),"blueprint.pdf")
    tf=template(cfg,placed); y.download_button("Download 1:1 drill template (PDF)",save(tf,"pdf"),"template_1to1.pdf"); plt.close("all")
    st.caption("Print the template at 100% / actual size.")
with tw:
    if designed:
        st.pyplot(wiring(cfg,placed,WIRES[ss.project]))
        st.dataframe([{"From":f"{a+1}. {placed[a]['n']}","To":f"{b+1}. {placed[b]['n']}","Type":k,"Connect":t} for a,b,k,t in WIRES[ss.project]],hide_index=True)
        for n in NOTES[ss.project]: st.write("• "+n)
        if cfg["kind"]=="legged":
            lf=leg(); st.pyplot(lf); st.download_button("Download leg drawing (PDF)",save(lf,"pdf"),"leg.pdf")
        plt.close("all")
    else: st.info("Wiring drawings are available for the reference projects with their original parts and size.")
with t2:
    for k in r["checks"]:
        (st.success if k["ok"] else st.error)(f"**{k['name']}: {k['value']}** (target: {k['limit']})\n\n{k['meaning']}"+("" if k["ok"] else f"\n\n**Fix:** {k['fix']}"))
    if r["run"]: st.metric("Estimated battery run time",f"{r['run']:.0f} min")
with t3:
    st.dataframe([{"Material":o["mat"],"Thickness mm":o["t"],"Passes":"Yes" if o["ok"] else "No","Weight g":round(o["mass"]),"Total Rs":o["total"],"Made by":MATS[o["mat"]]["how"]} for o in opts],hide_index=True)
    st.write("Cost breakdown (Rs, estimates)")
    st.dataframe([{"Item":k.replace("_"," "),"Rs":v} for k,v in r["cost"].items()],hide_index=True)
    st.dataframe([{"Component":n,"Qty":q,"Each Rs":PARTS[n]["inr"],"Total Rs":q*PARTS[n]["inr"]} for n,q in cfg["parts"].items()],hide_index=True)
with t4:
    how=MATS[mat]["how"]
    make={"3D print":f"Print flat, 0.2 mm layers, 4 walls, 40% infill, {r['t']} mm plate.","Laser cut":f"Send the outline and holes to a laser-cut shop, {r['t']} mm sheet.",
          "CNC cut":f"Order CNC cutting, {r['t']} mm sheet. Sand edges wet and wear a mask; carbon dust is harmful.","CNC / hand cut":f"Cut {r['t']} mm sheet, deburr edges, keep bare metal off circuit boards."}[how]
    for i,s in enumerate(["Buy the components and measure them; update sizes if yours differ.",make,"Print the 1:1 template, check the 50 mm line, mark and drill 3.2 mm holes.",
        "Mount heavy parts first (motors, battery), then boards on standoffs.","Wire with power off. Add a switch and fuse next to the battery.",
        "Test each part alone, then together. Check for heat after 5 minutes."],1): st.write(f"{i}. {s}")
with t5:
    q=st.text_input("Ask about this design")
    if q:
        facts=json.dumps(dict(cfg=cfg,material=mat,thickness=r["t"],checks=r["checks"],cost=r["cost"],layout=placed))
        try: st.write(ask_ai(f"You are a patient mechanical mentor for a beginner. Use these computed facts, explain jargon, never invent numbers, reply in the user's language, briefly.\n{facts}\nQuestion: {q}",ss.key,ss.model))
        except Exception as e:
            bad=[k for k in r["checks"] if not k["ok"]]
            st.write("AI is unavailable right now. "+(" ".join(f"{k['name']}: {k['fix']}" for k in bad) if bad else "All checks pass for this design.")); st.caption(str(e)[:200])
    for k,v in TERMS.items(): st.markdown(f"**{k}:** {v}")