"""Forces, stress and material efficiency view."""
import streamlit as st
import matplotlib.pyplot as plt

def stats(r,m):
    use=r["sigma"]/m["s"]*100
    return {"Weight (g)":round(r["mass"]),"Total cost (Rs)":r["total"],"Bending stress (MPa)":round(r["sigma"],2),
            "Strength used (%)":round(use,1),"Sag or tip bend (mm)":round(r["defl"],3),
            "Load before failure / plate weight":round(r["force"]*100/use/(r["plate"]/1000*9.81))}

def diagrams(cfg,r):
    F,L=r["force"],r["span"]; drone=cfg["kind"]=="drone"
    fig,(a,b)=plt.subplots(2,1,figsize=(8,5))
    a.plot([0,L],[0,0],lw=7,color="#678"); a.axis("off"); a.set_xlim(-L*.15,L*1.15); a.set_ylim(-1.6,1.8)
    def arrow(x,y0,y1,t,c):
        a.annotate("",xy=(x,y1),xytext=(x,y0),arrowprops=dict(arrowstyle="->",lw=2,color=c)); a.text(x,y0,t,ha="center",color=c,va="bottom" if y0>y1 else "top")
    if drone:
        a.plot([0,0],[-.8,.8],lw=8,color="k"); arrow(L,-1.1,0,f"Thrust {F:.1f} N","red")
        x,y=[0,L],[F*L/1000,0]
    else:
        arrow(L/2,1.2,0,f"Shock load {F:.1f} N","red")
        for p in (0,L): arrow(p,-1.1,0,f"Support {F/2:.1f} N","green")
        x,y=[0,L/2,L],[0,F*L/4000,0]
    a.set_title(f"Forces on the {'arm' if drone else 'base plate'} (span {L:.0f} mm)")
    b.fill_between(x,y,color="#f2cc8f"); b.plot(x,y,color="#a35"); b.set_title(f"Bending moment, peak {max(y):.2f} Nm"); b.set_xlabel("Position (mm)"); b.set_ylabel("Nm")
    fig.tight_layout(); return fig

def show(cfg,r,opts,mats,analyse):
    m=mats[r["mat"]]
    other=st.selectbox("Compare against",[o["mat"] for o in opts if o["mat"]!=r["mat"]])
    o=next(x for x in opts if x["mat"]==other); now,ref=stats(r,m),stats(o,mats[other])
    st.caption(f"{r['mat']} at {r['t']} mm. The small figure is the change compared with {other} at {o['t']} mm.")
    cols=st.columns(3)
    for i,(k,v) in enumerate(now.items()):
        cols[i%3].metric(k,v,delta=round(v-ref[k],3),delta_color="normal" if k.startswith("Load") else "off" if k.startswith("Strength") else "inverse")
    st.pyplot(diagrams(cfg,r)); plt.close("all")
    st.subheader("All materials, each at its chosen thickness")
    rows=[{"Material":x["mat"],"Thickness (mm)":x["t"],"Passes":"Yes" if x["ok"] else "No",**stats(x,mats[x["mat"]]),
           "Strength per density":round(mats[x["mat"]]["s"]/mats[x["mat"]]["rho"]),"Stiffness per density":round(mats[x["mat"]]["E"]/mats[x["mat"]]["rho"],1)} for x in opts]
    metric=st.selectbox("Chart",list(now)+["Strength per density","Stiffness per density"],index=5)
    st.bar_chart(rows,x="Material",y=metric); st.dataframe(rows,hide_index=True)
    st.subheader(f"Effect of thickness for {r['mat']}")
    st.line_chart([{"Thickness (mm)":t,"Safety factor":m["s"]/analyse(cfg,r["mat"],t)["sigma"]} for t in (2,3,4,5,6)],x="Thickness (mm)",y="Safety factor")
    st.caption("Low strength used means the plate is stronger than it needs to be. Higher load per plate weight means a more efficient structure. Simplified beam estimates.")
