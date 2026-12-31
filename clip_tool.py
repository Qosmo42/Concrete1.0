# Turns any video into a Discord clip tagged with a game. Given a Discord clip, it only changes the tag.
import math,sys,os,re,json,struct,subprocess,uuid,time,base64,tempfile,argparse,shutil,glob,collections
HERE=os.path.dirname(os.path.abspath(__file__)); APP=os.path.join(os.environ.get('APPDATA',HERE),'DiscordWidgetClips') if getattr(sys,'frozen',False) else HERE
SET=os.path.join(APP,'settings.json'); FFMPEG='ffmpeg'
CLIPS=BACK=''
QUIET=getattr(subprocess,'CREATE_NO_WINDOW',0)|getattr(subprocess,'BELOW_NORMAL_PRIORITY_CLASS',0)
THREADS=str(max(1,(os.cpu_count() or 2)//2))  # leave half of the processor to games and other programs
PROC=None; STOP=False
# Only real video and image files: playlists could make ffmpeg open a web address or a network share
LOCAL=['-protocol_whitelist','file','-format_whitelist','mov,matroska,webm,avi,gif,apng,png_pipe,webp_anim,webp_pipe,flv,mpegts,mpeg,mpegvideo,m4v,h264,hevc,av1,obu,ivf,asf,ogg,mxf,dv,wtv,rm,nut,swf,yuv4mpegpipe']
UID=bytes.fromhex('a1c8529933464db888f083f57a75a5ef')
CFG=json.load(open(os.path.join(HERE,'games.json'),encoding='utf8')); GAMES=CFG['games']; FAV=CFG['favorites']
FIELDS=('applicationId','applicationName','name'); MAX_TAG=8<<20
MAX_LEN=3600; MAX_SIZE=350_000_000; MAX_COPY=370_000_000  # Discord took a clip of 59:50 and 368 MB in a test; new encodes aim lower because they can overshoot
DEFAULT='Exit'  # this game has no icon or cover on Discord

def videos_dir():
    try:
        import winreg
        k=winreg.OpenKey(winreg.HKEY_CURRENT_USER,r'Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders')
        return os.path.expandvars(winreg.QueryValueEx(k,'My Video')[0])
    except OSError: return os.path.join(os.path.expanduser('~'),'Videos')

def write_file(path,data):
    # writes a whole file or nothing
    t=f'{path}.{uuid.uuid4().hex[:8]}.part'
    try:
        with open(t,'wb') as h: h.write(data); h.flush(); os.fsync(h.fileno())
        os.replace(t,path)
    finally:
        if os.path.exists(t): os.remove(t)

def put_clip(src,dst,change=None):
    # copies a finished clip into the clips folder under a temporary name, so Discord never sees half a file
    t=f'{dst}.{uuid.uuid4().hex[:8]}.part'
    try:
        with open(src,'rb') as a,open(t,'wb') as b:
            while d:=a.read(1<<22):
                if STOP: raise RuntimeError('stopped')
                b.write(d)
            if change: b.seek(change[0]); b.write(change[1]); b.truncate()
        if STOP: raise RuntimeError('stopped')
        os.replace(t,dst)
    finally:
        if os.path.exists(t): os.remove(t)

def use_clips(path,save=False):
    global CLIPS,BACK
    CLIPS=os.path.abspath(path); BACK=CLIPS+' - tag backup'
    if save:
        os.makedirs(APP,exist_ok=True); write_file(SET,json.dumps({'clips':CLIPS},ensure_ascii=False).encode('utf8'))

def find_clips():
    global CLIPS,BACK
    # clips folder: the one chosen by the user, otherwise the Discord default in Videos
    c=''
    try:
        with open(SET,encoding='utf8') as h: j=json.load(h)
        c=j.get('clips') if isinstance(j,dict) else ''
    except (OSError,ValueError): pass
    if not isinstance(c,str): c=''
    c=c or os.path.join(videos_dir(),'Discord Clips')  # a chosen folder that is gone is an error, never a silent switch to the default
    if os.path.isdir(c): use_clips(c); return True
    CLIPS=BACK=''; return False

def setup():
    while not find_clips():
        print('Could not find your Discord clips folder. Discord shows it in Settings > Clips.')
        c=input('Paste its path: ').strip().strip('"')
        if os.path.isdir(c): use_clips(c,True)

def find_ffmpeg():
    global FFMPEG
    w=os.path.join(os.environ.get('LOCALAPPDATA',''),'Microsoft','WinGet','Packages')
    for p in [os.path.join(HERE,'ffmpeg.exe'),shutil.which('ffmpeg')]+glob.glob(os.path.join(w,'Gyan.FFmpeg*','*','bin','ffmpeg.exe')):
        if p and os.path.exists(p): FFMPEG=p; return
    raise ValueError('ffmpeg is missing. Install it with: winget install Gyan.FFmpeg')

def ff(args,total=0,progress=None):
    # runs ffmpeg without a console window, returns stdout
    global PROC
    if STOP: raise RuntimeError('stopped')
    cmd=[FFMPEG,'-v','error','-nostdin','-y','-filter_threads',THREADS,'-filter_complex_threads',THREADS]+(['-progress','pipe:1'] if progress else [])
    for a in args[:-1]: cmd+=['-threads',THREADS,a] if a=='-i' else [a]
    cmd+=['-threads',THREADS,args[-1]]
    p=subprocess.Popen(cmd,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,creationflags=QUIET)
    PROC=p
    if STOP: p.kill()
    if progress:
        for l in p.stdout:
            m=re.match(rb'out_time_us=(\d+)',l)
            if m and total: progress(min(1,int(m[1])/1e6/total))
        out=b''
    else: out=p.stdout.read()
    p.stdout.close()
    if p.wait(): raise subprocess.CalledProcessError(p.returncode,'ffmpeg')
    return out

def stop():
    # called when the window closes: end the running conversion
    global STOP
    STOP=True
    if PROC and PROC.poll() is None: PROC.kill()

def info(f): return subprocess.run([FFMPEG,'-hide_banner','-nostdin',*LOCAL,'-i',f],stdin=subprocess.DEVNULL,capture_output=True,creationflags=QUIET).stderr.decode('utf8','replace')

def probe(f):
    # duration in seconds (0 if unknown) and stream kinds
    t=info(f)
    d=re.search(r'^  Duration: (\d+):(\d+):([\d.]+)',t,re.M)
    return (int(d[1])*3600+int(d[2])*60+float(d[3]) if d else 0),[k.lower() for k in re.findall(r'^  Stream #0:\d+.*?: (Video|Audio): (?!.*\(attached pic\))',t,re.M)]

def can_copy(f):
    # (video, audio): which streams already have the format of a Discord clip and need no new encoding
    t=info(f); S=re.findall(r'^  Stream #0:\d+.*?: (Video|Audio): (?!.*\(attached pic\))(.*)',t,re.M)
    v=next((x for k,x in S if k=='Video'),''); a=next((x for k,x in S if k=='Audio'),'')
    size=re.search(r', (\d+)x(\d+)',v); fps=re.search(r'([\d.]+) fps',v)
    video=bool(re.search(r'^Input #0, (mov|matroska)',t,re.M) and re.match(r'h264 \((Constrained Baseline|Baseline|Main|High)\)',v) and re.search(r', yuv420p[(,]',v) and 'rotation of' not in t
        and not re.search(r'top first|bottom first|top coded|bottom coded',v) and ('SAR' not in v or 'SAR 1:1' in v)
        and size and int(size[1])<=1920 and int(size[2])<=1080 and fps and float(fps[1])<=60)
    return video,bool(re.match(r'aac \(LC\)',a) and re.search(r'4[48][10]00 Hz, (stereo|mono)',a))

def my_id():
    # your Discord user ID is in nearly every clip you recorded, so take the most common one
    c=collections.Counter()
    for f in sorted(glob.glob(os.path.join(glob.escape(CLIPS),'*.mp4')),key=os.path.getmtime)[-60:]:
        try: m=find_meta(f)
        except (OSError,ValueError): m=None
        u=m[2].get('users') if m else None
        if isinstance(u,list): c.update({x for x in u if isinstance(x,str) and re.fullmatch('[0-9]{17,20}',x)})
    top=c.most_common(2)
    return [top[0][0]] if len(top)==1 or (top and top[0][1]>top[1][1]) else []  # a tie could be somebody else's ID

def restore():
    # returns how many clips got their old tag back and how many failed
    done=set(); failed=0
    tails=[os.path.join(d,n) for d,_,names in os.walk(BACK) for n in names if n.endswith('.tail')]
    when=lambda t: max(os.path.getmtime(x) for x in (t,t[:-5]+'.set') if os.path.exists(x))
    for t in sorted(tails,key=when,reverse=True):  # newest first: a moved clip can have two backups
        try: r=undo_one(t)
        except (OSError,ValueError) as e: r=False; print('could not restore:',os.path.basename(t),e)
        if r: done.add(os.path.normcase(r))
        elif r is False: failed+=1
    done=len(done)
    if not done and not failed: print('Nothing to restore.')
    return done,failed

def undo_one(t):
    # path of the restored clip, None: no matching clip, False: could not restore
    n,_,off=os.path.basename(t)[:-5].rpartition('@'); off=int(off)
    with open(t,'rb') as h: raw=h.read()
    old=parse(raw)
    if old is None: os.replace(t,t[:-5]+'.bad'); print('damaged backup, skipping:',n); return False
    rel=os.path.relpath(os.path.dirname(t),BACK); same=os.path.normpath(os.path.join(CLIPS,rel,n))
    found=[same]+[p for p in (os.path.join(d,n) for d,_,x in os.walk(CLIPS) if n in x) if os.path.normcase(p)!=os.path.normcase(same)]
    f=next((p for p in found if os.path.isfile(p) and tag_at(p,off)),None)
    if not f: print('no matching clip, skipping:',n); return None
    m=find_meta(f)
    if m:
        cur=dict(m[2]); wrote={}
        try:
            with open(t[:-5]+'.set',encoding='utf8') as h: wrote=json.load(h)
        except (OSError,ValueError): pass
        if not isinstance(wrote,dict) or not all(isinstance(v,list) for v in wrote.values()): wrote={}
        for k in FIELDS:  # undo only what retag wrote, keep later edits made in Discord
            if wrote and k in cur and cur[k] not in wrote.get(k,[]): continue
            if k in old: cur[k]=old[k]
            else: cur.pop(k,None)
        new=raw if cur==old else box(cur)
    else: new=raw  # the write was cut off, so put the whole old tag back
    write_tag(f,off,new)
    for x in (t,t[:-5]+'.set'):
        if os.path.exists(x): os.remove(x)
    print('restored:',n); return f

def write_tag(f,off,data):
    st=os.stat(f)
    with open(f,'r+b') as h: h.seek(off); h.write(data); h.truncate(); h.flush(); os.fsync(h.fileno())
    os.utime(f,ns=(st.st_atime_ns,st.st_mtime_ns))

def title_of(t): return '\u3164' if t=='-' else t  # a minus means an invisible character

def boxes(h,n):
    # start, size and type of every top-level mp4 box
    p=0
    while p+8<=n:
        h.seek(p); z,t=struct.unpack('>I4s',h.read(8))
        if z==1:
            b=h.read(8)
            if len(b)<8: return
            z=struct.unpack('>Q',b)[0]
        yield p,z,t
        if z<8: return
        p+=z

def parse(b):
    # the metadata inside a whole tag, None if it is damaged
    if len(b)<24 or struct.unpack('>I',b[:4])[0]!=len(b) or b[4:24]!=b'uuid'+UID: return None
    try: o=json.loads(b[24:].decode('utf8'))
    except (ValueError,RecursionError): return None
    return o if isinstance(o,dict) else None

def find_meta(f):
    n=os.path.getsize(f)
    with open(f,'rb') as h:
        for p,z,t in boxes(h,n):
            if t==b'uuid' and p+z==n and z<=MAX_TAG:
                h.seek(p); b=h.read(); o=parse(b); return (p,b,o) if o is not None else None
    return None

def tag_at(f,off):
    # is there a tag at this place, even one that was cut off while being written
    n=os.path.getsize(f)
    if n<off or not off: return False
    with open(f,'rb') as h:
        end=0
        for p,z,t in boxes(h,n):
            if p>=off: break
            end=p+z
        if end!=off: return False
        h.seek(off); b=h.read(24); return b[4:]==(b'uuid'+UID)[:max(0,len(b)-4)]

def box(meta):
    j=json.dumps(meta,ensure_ascii=False,separators=(',',':')).encode('utf8')
    return struct.pack('>I4s',24+len(j),b'uuid')+UID+j

def pick(name=None):
    if name:
        for g in GAMES:
            if g[1].lower()==name.lower(): return g
        sys.exit('No such game: '+name)
    while True:
        print('\nWhich game is it?')
        for i,g in enumerate(FAV,1): print(f'  {i}. {g}'+(' (no icon, barely visible)' if g=='Exit' else ''))
        a=input('Number or name: ').strip()
        if a.isdigit() and 1<=int(a)<=len(FAV): return pick(FAV[int(a)-1])
        hit=sorted((g for g in GAMES if a and a.lower() in g[1].lower()),key=lambda g:(g[1].lower()!=a.lower(),len(g[1])))[:15]
        if not hit: print('Nothing found, try another spelling.'); continue
        for i,g in enumerate(hit,1): print(f'  {i}. {g[1]}')
        b=input('Number (Enter to search again): ').strip()
        if b.isdigit() and 1<=int(b)<=len(hit): return hit[int(b)-1]

def num(text,default):
    a=input(f'{text} [{default:g}]: ').strip().replace(',','.')
    try: return float(a) if a else default
    except ValueError: return default

def retag(f,m,game,title=''):
    off,old,o=m; o=dict(o); o['applicationId'],o['applicationName']=game
    if title: o['name']=title_of(title)
    rel=os.path.relpath(os.path.abspath(f),CLIPS) if (os.path.abspath(f).lower()+os.sep).startswith(os.path.join(CLIPS,'').lower()) else None
    if not rel:
        # a clip from somewhere else: put a tagged copy in the clips folder, leave the original alone
        n,x=os.path.splitext(os.path.basename(f)); d=os.path.join(CLIPS,n+x)
        if os.path.exists(d): d=os.path.join(CLIPS,f'{n}_{uuid.uuid4().hex[:8]}{x}')
        put_clip(f,d,(off,box(o))); print('Copied to your Discord clips folder:',os.path.basename(d)); return
    b=os.path.join(BACK,f'{rel}@{off}'); os.makedirs(os.path.dirname(b),exist_ok=True); good=False
    if os.path.exists(b+'.tail'):
        with open(b+'.tail','rb') as h: good=parse(h.read()) is not None
    if not good: write_file(b+'.tail',old)
    wrote={}  # every value this tool ever wrote here, so undo also works when the write below fails
    if good:
        try:
            with open(b+'.set',encoding='utf8') as h: wrote=json.load(h)
        except (OSError,ValueError): pass
    wrote={k:(wrote.get(k) if isinstance(wrote,dict) and isinstance(wrote.get(k),list) else [])+[o[k]] for k in FIELDS if k in o}
    write_file(b+'.set',json.dumps(wrote).encode('utf8'))
    write_tag(f,off,box(o)); print('Tag changed:',game[1])

def is_anim(f):
    with open(f,'rb') as h: b=h.read(4096)
    return b[:4]==b'GIF8' or (b[:4]==b'RIFF' and b[8:12]==b'WEBP') or (b[:4]==b'\x89PNG')

def gif_to_video(f,tmp):
    # one lossless pass, then a whole number of repeats, so the loop has no jump
    one=tmp+'.one.mkv'; out=tmp+'.loop.mkv'; ok=False
    try:
        ff([*LOCAL,'-t','120','-i',f,'-vf',"scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease:flags=lanczos,format=rgba",'-c:v','ffv1','-an',one])
        d=probe(one)[0]
        if d<0.1: raise ValueError('this is a still image with a single frame')
        n=max(1,math.ceil(6/d))
        fc=("color=black:s=1280x720:r=60[k];[0:v]split[a][b];[a]scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,gblur=sigma=30,eq=brightness=-0.12[bg];"
            "[b]scale=1280:720:force_original_aspect_ratio=decrease:flags=lanczos[fg];[k][bg]overlay=shortest=1[x];[x][fg]overlay=(W-w)/2:(H-h)/2,format=yuv420p[v]")
        ff(['-stream_loop',str(n-1),'-i',one,'-filter_complex',fc,'-map','[v]','-t',str(min(d*n,120)),'-c:v','libx264','-preset','ultrafast','-qp','0',out])
        ok=True; return out,min(d*n,120)
    finally:
        for x in (one,)+(() if ok else (out,)):
            if os.path.exists(x): os.remove(x)

def convert(f,game,title,start,dur,progress=None):
    if is_anim(f):
        tmp=os.path.join(tempfile.gettempdir(),str(uuid.uuid4())); v=None
        try:
            print('Animated image, looping it...'); v,d=gif_to_video(f,tmp); return convert(v,game,title,0,d,progress)
        finally:
            if v and os.path.exists(v): os.remove(v)
    total,kinds=probe(f)
    if 'video' not in kinds: raise ValueError('the file has no video')
    if not total: raise ValueError('could not read the length of this video')
    start=max(0,min(start or 0,total-1)); dur=max(1,min(dur or total,MAX_LEN,total-start)); long=dur>120
    if long and min(shutil.disk_usage(d).free for d in (tempfile.gettempdir(),CLIPS))<1.2e9: raise OSError(28,'not enough free space')
    rate=int(MAX_SIZE*8/dur)-128000  # bits per second of video that keep the clip under MAX_SIZE
    video,audio=can_copy(f)
    video=video and not start and os.path.getsize(f)*dur/total<=MAX_COPY  # a copy can only start at the beginning
    w,h=(1920,1080) if not long or rate>4e6 else (1280,720) if rate>1.5e6 else (854,480)
    cid=str(uuid.uuid4()); safe=''.join(c if c.isascii() and c.isalnum() else '_' for c in game[1])[:20]
    out=os.path.join(CLIPS,f'{safe}_{cid}.mp4'); tmp=os.path.join(tempfile.gettempdir(),cid+'.mp4')
    try:
        a='0:a:0' if 'audio' in kinds else '1:a:0'
        cmd=['-ss',str(start),*LOCAL,'-i',f,'-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t',str(dur),'-map','0:V:0','-map',a,'-map',a,'-map',a,
         *(['-c:v','copy'] if video else ['-vf',f"scale='min({w},iw)':'min({h},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1",'-fpsmax','60' if not long or rate>1.5e6 else '30','-c:v','libx264','-preset','fast','-crf','19','-profile:v','high','-pix_fmt','yuv420p',
          *(['-maxrate',str(rate),'-bufsize',str(rate*2)] if long else [])]),
         *(['-c:a','copy'] if audio and not start else ['-c:a','aac','-b:a','128k' if long else '192k','-ar','48000','-ac','2']),'-map_metadata','-1','-map_chapters','-1','-movflags','+faststart']
        for i,n in enumerate(('0:all','0:application','0:all_copy')): cmd+=[f'-metadata:s:a:{i}',f'handler_name={n}']
        print('Copying...' if video else 'Converting...'); ff(cmd+[tmp],dur,progress)
        real=probe(tmp)[0]
        jpg=ff(['-ss',str(real/3),'-i',tmp,'-frames:v','1','-vf','scale=512:-2','-f','image2pipe','-c:v','mjpeg','-q:v','5','-'])
        ms=round(real*1000); now=int(time.time()*1000)
        meta={'id':cid,'version':6,'applicationName':game[1],'applicationId':game[0],'name':title,'users':my_id(),'length':ms,'thumbnail':'data:image/jpeg;base64,'+base64.b64encode(jpg).decode(),
         'createdAt':now,'clipMethod':'manual','type':'clip','syncTimestamp':now,'editMetadata':{'start':0,'end':ms/1000,'voiceAudio':True,'applicationAudio':True,'soundboardAudio':True,'crop':{'preset':'original'}},
         'decision':{'signal':{'type':'manual'},'timestamp':ms},'isCandidate':False,'isPosted':False,'originalStartMs':0,'originalEndMs':ms,'timeline':[],'tracks':[]}
        with open(tmp,'ab') as h: h.write(box(meta))
        if not find_meta(tmp): raise ValueError('the tag was not written')
        put_clip(tmp,out); print('Done:',os.path.basename(out))
        return out
    finally:
        if os.path.exists(tmp): os.remove(tmp)

def main():
    ap=argparse.ArgumentParser(); ap.add_argument('files',nargs='*'); ap.add_argument('--game'); ap.add_argument('--title'); ap.add_argument('--start',type=float); ap.add_argument('--dur',type=float); ap.add_argument('--ask',action='store_true'); ap.add_argument('--restore',action='store_true'); ap.add_argument('--folder',help='save clips here from now on')
    a=ap.parse_args()
    if a.folder:
        if not os.path.isdir(a.folder): sys.exit('No such folder: '+a.folder)
        use_clips(a.folder,True); print('Clips folder:',CLIPS)
        if not a.files and not a.restore: return
    setup(); print('Clips folder:',CLIPS)
    if a.restore: return restore()
    if not a.ask: a.game=a.game or DEFAULT; a.title='-' if a.title is None else a.title  # default: no icon and no title
    if not a.files: a.files=[input('Drag a video here and press Enter: ').strip().strip('"')]
    for f in a.files:
        print('\n===',os.path.basename(f))
        try:
            m=find_meta(f); g=pick(a.game)
            if m:
                retag(f,m,g,a.title if a.title is not None else input('Title (Enter to keep, minus for none): ').strip()); continue
            find_ffmpeg()
            t=a.title if a.title is not None else input('Clip title (minus for none): ').strip()
            if a.ask and a.start is None and not is_anim(f):
                start=num('Start at second',0); dur=num('Length in seconds (0 for the whole video, an hour at most)',a.dur or 0)
            else: start,dur=a.start,a.dur
            convert(f,g,title_of(t) or os.path.splitext(os.path.basename(f))[0],start,dur)
        except subprocess.CalledProcessError as e: print('Failed: ffmpeg could not process this file.')
        except Exception as e: print('Failed:',e)
    print('\nNow quit Discord completely (tray icon > Quit Discord) and open it again.')
if __name__=='__main__': main()
