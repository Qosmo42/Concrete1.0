"""LooseQualia6: a creature that looks at a picture and decides what to do to it next.

    python3.13 loose6.py          opens http://127.0.0.1:8066

Twins:   Kaamos and Ullakko get the same injured picture. The hidden original teaches them.
Imagine: one creature keeps changing a picture as it likes. Your thumbs teach it."""
import argparse,base64,io,json,queue,threading,time,traceback,webbrowser
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
import numpy as np
from PIL import Image,ImageOps
from mind import Mind
from world import *
HERE=Path(__file__).parent;NAMES=("dark","foggy","grey","blurry","scratched","snowy","brightness","contrast","colour","detail");TWINS=("kaamos","ullakko")
def jpg(im):
    b=io.BytesIO();im.save(b,"JPEG",quality=90);return b.getvalue()
def dream(g):
    """A place nobody asked for."""
    return str(g.choice(DREAMS))
class Creature:
    def __init__(s,hands,eye,size,data=HERE/"data",runs=HERE/"runs"):
        s.H,s.E,s.size,s.data,s.runs=hands,eye,size,Path(data),Path(runs);s.runs.mkdir(exist_ok=True);z=json.loads((s.data/"scale.json").read_text());s.mu,s.sd=np.array(z["mean"]),np.array(z["sd"])
        s.g=np.random.default_rng();s.lock=threading.RLock();s.pics={};s.np=int(time.time())*1000;s.inbox=s.own=None;s.votes=queue.Queue();s.skip=threading.Event();s.mode="twins";s.run=True;s.patience=12
        s.minds={w:Mind.load(json.loads(s._f(w).read_text()),seed=i) for i,w in enumerate(TWINS)};s.minds["imagine"]=Mind.load(json.loads(f.read_text()),seed=9) if (f:=s.runs/"imagine.json").exists() else Mind(IMAGINE,len(s.mu),trust=6.,half=12,seed=9,hope=3.)
        s.st=dict(version=0,mode=s.mode,running=True,status="waking up",caption="",start=None,original=None,twins={w:s._blank() for w in TWINS},imagine=s._blank(),waiting=0,round=0,score={w:0. for w in TWINS})
    def _f(s,w):
        f=s.runs/f"{w}.json";return f if f.exists() else s.data/f"{w}.json"
    @staticmethod
    def _blank():return dict(pic=None,thought="",strip=[],bars=[],hand=None,busy=False,done=False)
    def put(s,im):
        with s.lock:s.np+=1;s.pics[s.np]=jpg(im);s.pics.pop(s.np-250,None);return s.np
    def say(s,who=None,**k):
        with s.lock:
            d=s.st if who is None else s.st["imagine"] if who=="imagine" else s.st["twins"][who];d.update(k);s.st["version"]+=1
    def state(s):
        with s.lock:
            o=json.loads(json.dumps(s.st));o.update(habits={w:dict(hands=m.hands,F=np.round(m.F,3).tolist(),trust=m.trust,age=m.age) for w,m in s.minds.items()},mode=s.mode,running=s.run,patience=s.patience);return o
    def save(s):
        for w,m in s.minds.items():(s.runs/f"{w}.json").write_text(json.dumps(m.dump()))
    def see(s,im):return (s.E.see(im)-s.mu)/s.sd
    def notice(s,phi):
        o=[NAMES[i] for i in np.argsort(-phi[:6]) if phi[i]>.8][:2];return "It looks "+" and ".join(o)+"." if o else "Nothing looks wrong to me."
    def think(s,who,im,curious,skip=()):
        m=s.minds[who];phi=s.see(im);k,e,pull=m.choose(phi,curious,skip);alt=int(np.where(np.isin(np.arange(len(e)),list(skip)),-1e9,e).argmax())
        s.say(who,bars=[dict(hand=h,worth=round(float(e[i]),1),habit=round(float(m.trust*m.F[i]),1),used=i in skip) for i,h in enumerate(m.hands)],hand=None if k is None else m.hands[k]);w=s.notice(phi) if who!="imagine" else ""
        if k is None:return phi,None,(w+" I would leave it alone.").strip()
        t=f"I reach for {m.hands[k].upper()}."
        if k!=alt:
            lean=e+m.trust*m.F;lean[list(skip)]=-1e9        # would habit alone have turned the choice?
            t+=f" I expected more from {m.hands[alt]}, but "+("this hand is a habit." if int(lean.argmax())==k else "I am curious.")
        return phi,k,(w+" "+t).strip()
    def fresh(s):
        """(picture, hidden original or None, caption). An uploaded picture has no original."""
        s.own=None
        if s.inbox is not None:im,s.inbox=s.inbox,None;s.own=im;return im,None,"your picture"
        t=dream(s.g);s.say(status="dreaming up a place");im=s.H(t,size=s.size,seed=int(s.g.integers(1<<30)));return im,im,t.replace("a photograph of ","")
    def stop(s,mode):return s.skip.is_set() or s.mode!=mode or not s.run
    def twins(s):
        s.skip.clear();im,o,cap=s.fresh()
        for w in TWINS:s.say(w,**s._blank())
        if o is not None:
            kinds=list(s.g.choice(INJURIES,size=2,replace=False));s.say(status="the world damages it: "+" + ".join(kinds))
            for k in sorted(kinds,key=lambda k:("snow","blur","grey","fog","dark","scratch").index(k)):im=s.H(SNOW,im,1) if k=="snow" else injure(im,k,str(s.g.random()))
            cap+=" · "+" + ".join(kinds)
        p=s.put(im);s.say(caption=cap,start=p,original=None,round=s.st["round"]+1);start=None if o is None else s.E.apart(im,o);cur={};used={w:[] for w in TWINS};on=list(TWINS);log=dict(picture=cap,start=start,twins={})
        for w in TWINS:cur[w]=im;s.say(w,pic=p,strip=[dict(pic=p,label="found",gain=None)])
        away={w:start for w in TWINS}
        for step in range(3):
            for w in list(on):
                if s.stop("twins"):return
                phi,k,t=s.think(w,cur[w],.5,used[w]);s.say(w,thought=t,busy=k is not None);m=s.minds[w]
                if k is None:on.remove(w);s.say(w,done=True);continue
                s.say(status=f"{w.title()} is painting");new=s.H(MEND[m.hands[k]],cur[w],seed=int(s.g.integers(1<<30)));used[w].append(k);m.practise(k);g=None
                if o is not None:
                    d=s.E.apart(new,o);g=away[w]-d;away[w]=d;m.learn(phi,k,g)
                    t+=f" It came {g:.0f} points closer." if g>1 else f" Worse! {-g:.0f} points further away." if g<-1 else " That changed nothing much."
                cur[w]=new;q=s.put(new);s.say(w,pic=q,thought=t,busy=False,strip=s.st["twins"][w]["strip"]+[dict(pic=q,label=m.hands[k],gain=None if g is None else round(g,1))])
        for w in TWINS:s.say(w,done=True);log["twins"][w]=dict(hands=[s.minds[w].hands[k] for k in used[w]],end=away[w])
        if o is not None:
            s.say(original=s.put(o));sc=dict(s.st["score"])
            for w in TWINS:sc[w]=round(sc[w]+start-away[w],1)
            s.say(score=sc,status="the hidden original")
        else:s.say(status="finished. There is no original, so they learned nothing")
        s.diary(log,[im,*cur.values()]+([o] if o is not None else []));s.save();s.skip.wait(9)
    def imagine(s):
        s.skip.clear();im,_,cap=s.fresh();s.say("imagine",**s._blank());p=s.put(im);s.say(caption=cap,start=p,original=None,round=s.st["round"]+1);s.say("imagine",pic=p,strip=[dict(pic=p,label="found",gain=None)]);used=[];m=s.minds["imagine"];frames=[im];log=dict(picture=cap,imagined=[])
        for step in range(4):
            if s.stop("imagine"):break
            phi,k,t=s.think("imagine",im,1.,used)
            if k is None:s.say("imagine",thought=t);break
            s.say("imagine",thought=t,busy=True);s.say(status="imagining");new=s.H(IMAGINE[m.hands[k]],im,seed=int(s.g.integers(1<<30)));used.append(k);m.practise(k);q=s.put(new);strip=s.st["imagine"]["strip"]
            while not s.votes.empty():s.votes.get()
            s.say("imagine",pic=q,busy=False,strip=strip+[dict(pic=q,label=m.hands[k],gain=None)]);s.say(waiting=time.time()+s.patience,status="do you like it?");v=0;end=time.time()+s.patience
            while time.time()<end and not s.stop("imagine"):
                try:v=s.votes.get(timeout=.25);break
                except queue.Empty:pass
            s.say(waiting=0)
            if v:m.learn(phi,k,10*v)
            if v<0:s.say("imagine",pic=s.put(im),thought="You did not like that. I put it back.",strip=strip)
            else:
                im=new;frames.append(im);s.say("imagine",strip=strip+[dict(pic=q,label=m.hands[k],gain=10 if v else None)],**({"thought":"You liked it. I will remember."} if v else {}))
            log["imagined"].append([m.hands[k],v]);s.save()
            if v:s.skip.wait(1.5)                             # time to read the answer
        s.say("imagine",done=True);s.diary(log,frames);s.say(status="finished");s.skip.wait(4)
    def diary(s,log,ims):
        d=s.runs/time.strftime("%Y%m%d-%H%M%S");d.mkdir(exist_ok=True);w=Image.new("RGB",(sum(i.width for i in ims),max(i.height for i in ims)));x=0
        for i in ims:w.paste(i,(x,0));x+=i.width
        w.save(d/"strip.jpg",quality=90);(d/"diary.json").write_text(json.dumps(log,indent=1))
    def live(s):
        while True:
            if not s.run:s.say(status="resting");time.sleep(.5);continue
            try:getattr(s,s.mode)()
            except Exception as e:traceback.print_exc();s.say(status=f"{type(e).__name__}: {e}");time.sleep(3)
    def act(s,r):
        a=r.get("do")
        if a=="mode" and r.get("mode") in ("twins","imagine"):s.mode=r["mode"];s.inbox=s.own if s.inbox is None else s.inbox;s.skip.set()   # your picture follows you to the other mode
        elif a=="run":s.run=bool(r.get("on"))
        elif a=="next":s.skip.set()
        elif a=="vote":s.votes.put(1 if r.get("v",0)>0 else -1)
        elif a=="trust" and r.get("who") in s.minds:s.minds[r["who"]].trust=float(np.clip(float(r["v"]),0,40))
        elif a=="swap":
            x,y=[s.minds[w] for w in TWINS];x.F,y.F=y.F,x.F
        elif a=="photo":
            im=ImageOps.exif_transpose(Image.open(io.BytesIO(base64.b64decode(r["data"].split(",")[-1])))).convert("RGB");k=s.size/max(im.size);s.inbox=im.resize([max(64,int(v*k)//16*16) for v in im.size],Image.LANCZOS);s.skip.set()
        s.say();return dict(ok=True)
def handler(c):
    class Q(BaseHTTPRequestHandler):
        def log_message(s,*a):pass
        def out(s,b,t="application/json",code=200):
            s.send_response(code);s.send_header("Content-Type",t);s.send_header("Content-Length",str(len(b)));s.send_header("Cache-Control","max-age=3600" if t=="image/jpeg" else "no-store");s.end_headers();s.wfile.write(b)
        def do_GET(s):
            if s.path=="/":return s.out((HERE/"static/index.html").read_bytes(),"text/html; charset=utf-8")
            if s.path=="/api/state":return s.out(json.dumps(c.state()).encode())
            if s.path.startswith("/pic/"):
                b=c.pics.get(int(s.path[5:])) if s.path[5:].isdigit() else None
                if b:return s.out(b,"image/jpeg")
            s.out(b"{}",code=404)
        def do_POST(s):
            # only the page itself may talk to the creature
            if s.headers.get("Content-Type")!="application/json":return s.out(b"{}",code=415)
            try:n=int(s.headers.get("Content-Length",0));r=c.act(json.loads(s.rfile.read(n))) if n<40_000_000 else dict(error="picture too large")
            except Exception as e:r=dict(error=f"{type(e).__name__}: {e}")
            s.out(json.dumps(r).encode())
    return Q
def main():
    p=argparse.ArgumentParser(description=__doc__,formatter_class=argparse.RawDescriptionHelpFormatter);p.add_argument("--port",type=int,default=8066);p.add_argument("--size",type=int,default=512);p.add_argument("--no-browser",action="store_true");a=p.parse_args()
    from hands import Hands
    from eye import Eye
    print("waking up (the first time takes a minute or two)");c=Creature(Hands([*DREAMS,SNOW,*MEND.values(),*IMAGINE.values()]),Eye(),a.size);threading.Thread(target=c.live,daemon=True).start();u=f"http://127.0.0.1:{a.port}";sv=ThreadingHTTPServer(("127.0.0.1",a.port),handler(c));print("LooseQualia6 at",u,"(Ctrl+C to stop)",flush=True)
    if not a.no_browser:webbrowser.open(u)
    try:sv.serve_forever()
    except KeyboardInterrupt:c.save()
if __name__=="__main__":main()
