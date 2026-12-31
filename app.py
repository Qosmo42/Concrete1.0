# Window for clip_tool: drop a video or GIF, press Make clip.
import sys,os,ctypes,threading,queue,subprocess
import tkinter as tk
from tkinter import ttk,filedialog
import clip_tool as core

BG,FIELD,LINE,TEXT,MUTED='#17171c','#222229','#45454f','#f1f1f5','#a9a9b6'
ACCENT,ACCENT_HI,ON_ACCENT,BAD='#a5adff','#bcc2ff','#14142b','#ff9d94'
NO_GAME='No icon (hidden)'
TYPES=[('Videos and GIFs','*.mp4 *.mov *.mkv *.webm *.avi *.m4v *.gif *.webp *.apng *.png'),('All files','*.*')]

def clock(s):
    # 3590 -> "59:50"
    s=round(s); return f'{s//3600}:{s//60%60:02}:{s%60:02}' if s>=3600 else f'{s//60}:{s%60:02}'

def seconds(t):
    # "75" or "1:15" -> 75.0
    t=t.strip().replace(',','.')
    if not t: return 0.0
    v=0.0
    for p in t.split(':'): v=v*60+float(p)
    if v<0 or v!=v or v==float('inf'): raise ValueError
    return v

class App:
    def __init__(self,root,files=()):
        self.root=root; self.q=queue.Queue(); self.files=[]; self.busy=False; self.hot=False; self.worker=None; self.bar=None
        self.k=k=root.winfo_fpixels('1i')/96; px=self.px=lambda n: round(n*k)
        self.f=('Segoe UI',10); self.big=('Segoe UI Semibold',13)
        root.title('Discord Widget Clips'); root.configure(bg=BG,padx=px(20),pady=px(20)); root.resizable(False,False)
        try: root.iconbitmap(os.path.join(core.HERE,'app.ico'))
        except tk.TclError: pass
        self.style()
        z=self.zone=tk.Canvas(root,width=px(420),height=px(168),bg=FIELD,highlightthickness=2,highlightbackground=BG,highlightcolor=ACCENT,cursor='hand2',takefocus=1)
        z.grid(row=0,column=0,columnspan=2,sticky='ew')
        for e in ('<Button-1>','<Return>','<space>'): z.bind(e,self.choose)
        z.bind('<Enter>',lambda e:self.hover(True)); z.bind('<Leave>',lambda e:self.hover(False)); z.bind('<Configure>',lambda e:self.draw())
        self.game=tk.StringVar(value=NO_GAME); self.title=tk.StringVar(); self.start=tk.StringVar(value='0:00'); self.length=tk.StringVar()
        self.combo=ttk.Combobox(root,textvariable=self.game,values=self.matches(''),font=self.f,height=12)
        self.combo.bind('<KeyRelease>',lambda e:self.combo.configure(values=self.matches(self.game.get())))
        self.combo.bind('<FocusIn>',lambda e:self.combo.select_range(0,'end'))
        self.row(1,'Game',self.combo,'Type to search 25,000 games',20)
        self.row(3,'Title',ttk.Entry(root,textvariable=self.title,font=self.f),'Leave empty for no title',12)
        t=tk.Frame(root,bg=BG); ttk.Entry(t,textvariable=self.start,font=self.f,width=8).pack(side='left')
        tk.Label(t,text='Length',bg=BG,fg=TEXT,font=self.f).pack(side='left',padx=(px(20),px(10))); ttk.Entry(t,textvariable=self.length,font=self.f,width=8).pack(side='left')
        self.row(5,'Start at',t,'Leave length empty for the whole video, up to 1 hour',12,'w')
        d=tk.Frame(root,bg=BG); self.path=tk.Label(d,bg=BG,fg=TEXT,font=self.f,anchor='w',width=30); self.path.pack(side='left',fill='x',expand=True)
        self.change=ttk.Button(d,text='Change',style='Quiet.TButton',command=self.change_folder); self.change.pack(side='right')
        self.row(7,'Save to',d,'Must match Discord Settings > Clips',12)
        self.go=ttk.Button(root,text='Make clip',style='Go.TButton',command=self.make,state='disabled'); self.go.grid(row=9,column=0,columnspan=2,sticky='ew',pady=(px(20),px(12)))
        b=tk.Frame(root,bg=BG); b.grid(row=10,column=0,columnspan=2,sticky='ew')
        self.open=ttk.Button(b,text='Open clips folder',style='Quiet.TButton',command=self.open_folder); self.open.pack(side='left')
        self.undo=ttk.Button(b,text='Undo tag changes',style='Quiet.TButton',command=self.restore); self.undo.pack(side='right')
        root.columnconfigure(1,weight=1); self.say(); core.find_clips(); self.show_folder()
        if hasattr(root,'drop_target_register'):
            root.drop_target_register('DND_Files')
            root.dnd_bind('<<DropEnter>>',lambda e:self.hover(True)); root.dnd_bind('<<DropLeave>>',lambda e:self.hover(False)); root.dnd_bind('<<Drop>>',lambda e:self.take(root.tk.splitlist(e.data)))
        root.protocol('WM_DELETE_WINDOW',self.close); root.after(80,self.poll)
        if files: self.take(files)

    def style(self):
        s=ttk.Style(self.root); s.theme_use('clam'); px=self.px
        for n in ('TEntry','TCombobox'):
            s.configure(n,fieldbackground=FIELD,background=FIELD,foreground=TEXT,insertcolor=TEXT,arrowcolor=TEXT,bordercolor=LINE,lightcolor=FIELD,darkcolor=FIELD,selectbackground=ACCENT,selectforeground=ON_ACCENT,padding=px(6),arrowsize=px(14))
            s.map(n,bordercolor=[('focus',ACCENT),('hover',MUTED)],lightcolor=[('focus',ACCENT)],darkcolor=[('focus',ACCENT)],fieldbackground=[('disabled',BG)],foreground=[('disabled',MUTED)],arrowcolor=[('disabled',LINE)],background=[('active',LINE)])
        s.configure('Go.TButton',font=('Segoe UI Semibold',11),background=ACCENT,foreground=ON_ACCENT,bordercolor=ACCENT,lightcolor=ACCENT,darkcolor=ACCENT,focuscolor=ON_ACCENT,padding=px(9))
        s.map('Go.TButton',background=[('disabled',FIELD),('active',ACCENT_HI)],foreground=[('disabled',MUTED)],bordercolor=[('disabled',LINE)],lightcolor=[('disabled',FIELD),('active',ACCENT_HI)],darkcolor=[('disabled',FIELD),('active',ACCENT_HI)])
        s.configure('Quiet.TButton',font=('Segoe UI',9),background=BG,foreground=MUTED,bordercolor=BG,lightcolor=BG,darkcolor=BG,focuscolor=ACCENT,padding=(px(4),px(3)))
        s.map('Quiet.TButton',background=[('active',FIELD)],foreground=[('disabled',LINE),('active',TEXT)],bordercolor=[('active',FIELD)],lightcolor=[('active',FIELD)],darkcolor=[('active',FIELD)])
        for o,v in (('background',FIELD),('foreground',TEXT),('selectBackground',ACCENT),('selectForeground',ON_ACCENT),('font',self.f),('borderWidth',0)): self.root.option_add('*TCombobox*Listbox.'+o,v)
        s.configure('Vertical.TScrollbar',background=LINE,troughcolor=FIELD,bordercolor=FIELD,lightcolor=LINE,darkcolor=LINE,arrowcolor=TEXT)

    def row(self,r,label,widget,hint,gap,stick='ew'):
        px=self.px
        tk.Label(self.root,text=label,bg=BG,fg=TEXT,font=self.f).grid(row=r,column=0,sticky='w',pady=(px(gap),0),padx=(0,px(16)))
        widget.grid(row=r,column=1,sticky=stick,pady=(px(gap),0))
        tk.Label(self.root,text=hint,bg=BG,fg=MUTED,font=('Segoe UI',9)).grid(row=r+1,column=1,sticky='w',pady=(px(2),0))

    def matches(self,t):
        t=t.strip().lower()
        if not t or t==NO_GAME.lower(): return [NO_GAME]+[g for g in core.FAV if g!=core.DEFAULT]
        return [g[1] for g in sorted((g for g in core.GAMES if t in g[1].lower()),key=lambda g:(g[1].lower()!=t,not g[1].lower().startswith(t),len(g[1])))[:40]]

    # drop area
    def say(self,head='Drop a video or GIF here',body='or click to choose a file',color=TEXT,bar=None): self.msg=(head,body,color); self.bar=bar; self.draw()
    def hover(self,on): self.hot=on and not self.busy; self.draw()
    def draw(self):
        z,px=self.zone,self.px; w,h=z.winfo_width(),z.winfo_height(); z.delete('all')
        if w<10: return
        z.create_rectangle(px(10),px(10),w-px(10),h-px(10),outline=ACCENT if self.hot else LINE,dash=() if self.busy else (6,4),width=max(1,px(1)))
        head,body,color=self.msg
        a=z.create_text(w/2,0,text=head,fill=color,font=self.big,width=w-px(52),justify='center',anchor='n'); b=z.create_text(w/2,0,text=body,fill=MUTED,font=self.f,width=w-px(52),justify='center',anchor='n')
        ha,hb=[z.bbox(i)[3]-z.bbox(i)[1] for i in (a,b)]; tot=ha+hb+px(4)+(px(20) if self.bar is not None else 0); y=(h-tot)/2
        z.coords(a,w/2,y); z.coords(b,w/2,y+ha+px(4))
        if self.bar is not None:
            y+=ha+hb+px(18); x0,x1=px(40),w-px(40); z.create_rectangle(x0,y,x1,y+px(4),fill=LINE,width=0); z.create_rectangle(x0,y,x0+(x1-x0)*self.bar,y+px(4),fill=ACCENT,width=0)

    def choose(self,e=None):
        if self.busy: return
        self.zone.focus_set(); f=filedialog.askopenfilenames(parent=self.root,title='Choose a video or GIF',filetypes=TYPES)
        if f: self.take(f)
    def take(self,files):
        self.hot=False
        if self.busy: return
        self.files=[os.path.normpath(f) for f in files if os.path.isfile(f)]
        if not self.files: self.go.state(['disabled']); return self.say('That is not a file','Drop a video or GIF, not a folder.',BAD)
        self.ready(); self.go.state(['!disabled']); self.go.focus_set()
    def ready(self):
        if not self.files: return self.say()
        n=os.path.basename(self.files[0]); n=n if len(n)<46 else n[:30]+'...'+n[-12:]
        self.say(n if len(self.files)==1 else f'{len(self.files)} files','Press Make clip, or drop another file to replace it')

    def folder(self):
        ok=core.find_clips(); self.show_folder()
        if ok: return True
        self.say('Choose your Discord clips folder','Discord shows it in Settings > Clips.'); self.root.update_idletasks()
        if self.change_folder(): return True
        self.say('No clips folder chosen','Discord shows it in Settings > Clips. Press Make clip to try again.',BAD); return False
    def show_folder(self):
        p=core.CLIPS if os.path.isdir(core.CLIPS) else ''
        self.path.configure(text=p if len(p)<34 else '...'+p[-30:],fg=TEXT) if p else self.path.configure(text='Not found, press Change',fg=BAD)
    def change_folder(self):
        d=filedialog.askdirectory(parent=self.root,title='Your Discord clips folder (Discord: Settings > Clips)',initialdir=core.CLIPS or core.videos_dir(),mustexist=True)
        if not d: return False
        try: core.use_clips(d,True)
        except OSError: self.say('Could not save this choice','The settings file is not writable.',BAD); return False
        self.show_folder(); self.ready(); return True
    def open_folder(self):
        if self.folder(): os.startfile(core.CLIPS)

    def lock(self,on):
        self.busy=on; self.zone.configure(cursor='' if on else 'hand2')
        for w in (self.go,self.undo,self.change,self.open): w.state(['disabled' if on else '!disabled'])
        if not on and not self.files: self.go.state(['disabled'])
    def make(self):
        if self.busy or not self.files: return
        name=self.game.get().strip()
        g=next((g for g in core.GAMES if g[1].lower()==(core.DEFAULT if name in ('',NO_GAME) else name).lower()),None)
        if not g: self.combo.focus_set(); return self.say('Pick a game from the list',f'"{name[:40]}" is not a game Discord knows.',BAD)
        try: start=seconds(self.start.get())
        except ValueError: return self.say('Check the start time','Write it like 75 or 1:15.',BAD)
        try: length=seconds(self.length.get())
        except ValueError: return self.say('Check the length','Write it like 75 or 1:15, or leave it empty.',BAD)
        if not self.folder(): return
        self.lock(True); self.say('Making the clip...','Starting',bar=0)
        self.worker=threading.Thread(target=work,args=(list(self.files),g,self.title.get().strip() or '-',start,self.q.put,length),daemon=True); self.worker.start()
    def close(self):
        core.stop()
        if self.worker: self.worker.join(5)  # let it delete its temporary files
        self.root.destroy()
    def restore(self):
        if self.busy or not self.folder(): return
        n,failed=core.restore()
        if failed: return self.say('Some tags were not restored',f'{n} restored, {failed} failed. Quit Discord completely and try again.',BAD)
        self.say('Original tags restored' if n else 'Nothing to undo',f'{n} clip{"s"*(n!=1)} changed back. Restart Discord to see it.' if n else 'No clips recorded by Discord were changed.')
    def poll(self):
        try:
            while True:
                m=self.q.get_nowait()
                if m[0]=='progress': self.say(self.msg[0],m[1],bar=m[2])
                else:
                    ok,bad=m[1],m[2]; self.files=[]; self.lock(False)
                    if bad and not ok: self.say('Could not make the clip',bad[0],BAD)
                    else: self.say('Clip ready' if ok==1 else f'{ok} clips ready',(f'{len(bad)} failed: {bad[0]}\n' if bad else m[3])+'Quit Discord from the tray icon and open it again. Then add the clip to the Clips widget on your profile.')
        except queue.Empty: pass
        self.root.after(80,self.poll)

def why(label,e):
    if isinstance(e,subprocess.CalledProcessError): return f'{label}: this file could not be read as a video'
    if isinstance(e,OSError) and e.errno==28: return f'{label}: the disk is full'
    if isinstance(e,PermissionError): return f'{label}: the file is in use, quit Discord and try again'
    return f'{label}: {e}'

def work(files,game,title,start,put,length=None):
    ok,bad,note=0,[],''
    for f in files:
        if core.STOP: break
        n=os.path.basename(f); label=n if len(n)<46 else n[:30]+'...'+n[-12:]
        try:
            put(('progress',label,0)); core.find_ffmpeg(); m=core.find_meta(f)
            if m: core.retag(f,m,game,title)
            else:
                if start and not core.is_anim(f):
                    total=core.probe(f)[0]
                    if total and start>=total: raise ValueError(f'the start time is past the end of the video ({total:.0f} s)')
                out=core.convert(f,game,core.title_of(title),start,length,lambda p:put(('progress',label,p)))
                if len(files)==1: note=f'Length {clock(core.find_meta(out)[2]["length"]/1000)}. '
            ok+=1
        except Exception as e:
            if core.STOP: break
            bad.append(why(label,e))
    put(('done',ok,bad,note)); return ok,bad

def main():
    a=sys.argv[1:]
    if a[:1]==['--convert']:  # no window, for scripts and tests
        if not core.find_clips(): sys.exit(2)
        g=next(g for g in core.GAMES if g[1]==core.DEFAULT); ok,bad=work(a[1:],g,'-',0,lambda m:None); sys.exit(1 if bad or not ok else 0)
    try: ctypes.windll.shcore.SetProcessDpiAwareness(1)
    except (AttributeError,OSError): pass
    try:
        from tkinterdnd2 import TkinterDnD; root=TkinterDnD.Tk()
    except (ImportError,RuntimeError): root=tk.Tk()
    root.withdraw(); App(root,a); root.update_idletasks()
    try:  # dark title bar
        h=ctypes.windll.user32.GetParent(root.winfo_id()); v=ctypes.c_int(1); ctypes.windll.dwmapi.DwmSetWindowAttribute(h,20,ctypes.byref(v),4)
    except (AttributeError,OSError): pass
    w,h=root.winfo_reqwidth(),root.winfo_reqheight(); root.geometry(f'+{(root.winfo_screenwidth()-w)//2}+{(root.winfo_screenheight()-h)//3}'); root.deiconify(); root.mainloop()

if __name__=='__main__': main()
