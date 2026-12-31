# Run: python test_clip.py  (needs ffmpeg on PATH or next to clip_tool.py)
import os,socket,threading,shutil,glob,hashlib,pathlib,tempfile,unittest
import clip_tool as c, app, update_games

class Clips(unittest.TestCase):
    @classmethod
    def setUpClass(k):
        c.find_ffmpeg(); k.tmp=tempfile.TemporaryDirectory(); t=k.tmp.name; k.src=os.path.join(t,'my & video é'); os.makedirs(k.src)
        c.use_clips(os.path.join(t,'Discord Clips')); os.makedirs(c.CLIPS); k.game=next(g for g in c.GAMES if g[1]==c.DEFAULT); p=lambda n: os.path.join(k.src,n)
        c.ff(['-f','lavfi','-i','testsrc2=s=640x360:r=30:d=5','-f','lavfi','-i','sine=440:d=5','-c:v','libx264','-preset','ultrafast',p('sound.mp4')])
        c.ff(['-f','lavfi','-i','testsrc2=s=358x640:r=30:d=3','-c:v','libx264','-preset','ultrafast',p('silent.mkv')])
        c.ff(['-f','lavfi','-i','testsrc2=s=321x200:r=10:d=2',p('loop.gif')]); c.ff(['-f','lavfi','-i','testsrc2=s=64x64','-frames:v','1',p('still.png')]); pathlib.Path(p('text.mp4')).write_text('x')
    @classmethod
    def tearDownClass(k): k.tmp.cleanup()
    def run_one(self,n,start=0,title='-'):
        old=set(glob.glob(os.path.join(glob.escape(c.CLIPS),'*'))); seen=[]; ok,bad=app.work([os.path.join(self.src,n)],self.game,title,start,seen.append)
        new=set(glob.glob(os.path.join(glob.escape(c.CLIPS),'*')))-old; return ok,bad,(c.find_meta(new.pop())[2] if new else None),seen
    def test_video(self):
        ok,bad,m,seen=self.run_one('sound.mp4'); self.assertEqual((ok,bad),(1,[])); self.assertEqual((m['applicationId'],m['name']),(self.game[0],'\u3164')); self.assertAlmostEqual(m['length'],5000,delta=100); self.assertTrue(any(s[0]=='progress' and s[2]>0 for s in seen))
    def test_start_and_title(self):
        m=self.run_one('sound.mp4',2,'Hi')[2]; self.assertEqual(m['name'],'Hi'); self.assertAlmostEqual(m['length'],3000,delta=100)
    def test_silent(self): self.assertEqual(self.run_one('silent.mkv')[0],1)
    def test_gif_loops(self): self.assertGreater(self.run_one('loop.gif')[2]['length'],5500)
    def test_bad_files(self):
        for n,s in (('still.png',0),('text.mp4',0),('sound.mp4',99)):
            ok,bad,m,_=self.run_one(n,s); self.assertEqual((ok,len(bad),m),(0,1,None))
    def test_retag_and_restore(self):
        shutil.rmtree(c.BACK,ignore_errors=True)
        self.run_one('silent.mkv'); f=sorted(glob.glob(os.path.join(c.CLIPS,'*.mp4')))[0]; h=lambda: hashlib.sha256(pathlib.Path(f).read_bytes()).hexdigest(); a=h()
        c.retag(f,c.find_meta(f),next(g for g in c.GAMES if g[1]=='Minecraft'),'x'); self.assertEqual(c.find_meta(f)[2]['applicationName'],'Minecraft'); self.assertEqual(c.restore(),(1,0)); self.assertEqual(h(),a)
    def test_clip_from_other_folder(self):
        m=self.run_one('silent.mkv')[2]; inside=next(f for f in glob.glob(os.path.join(c.CLIPS,'*.mp4')) if c.find_meta(f)[2]['id']==m['id'])
        out=os.path.join(self.src,'friend.mp4'); os.replace(inside,out); a=pathlib.Path(out).read_bytes()
        for _ in range(2): self.assertIsNotNone(self.run_one('friend.mp4')[2])
        self.assertEqual(pathlib.Path(out).read_bytes(),a)
    def test_restore_in_subfolder(self):
        d=os.path.join(c.CLIPS,'sub [1]'); os.makedirs(d); m=self.run_one('silent.mkv')[2]; f=next(f for f in glob.glob(os.path.join(c.CLIPS,'*.mp4')) if c.find_meta(f)[2]['id']==m['id'])
        g=os.path.join(d,os.path.basename(f)); os.replace(f,g); a=pathlib.Path(g).read_bytes(); n=len(glob.glob(os.path.join(c.CLIPS,'*.mp4')))
        c.retag(g,c.find_meta(g),self.game,'x'); self.assertNotEqual(pathlib.Path(g).read_bytes(),a); self.assertEqual(len(glob.glob(os.path.join(c.CLIPS,'*.mp4'))),n); c.restore(); self.assertEqual(pathlib.Path(g).read_bytes(),a)
    def test_undo_keeps_later_edits(self):
        m=self.run_one('silent.mkv')[2]; f=next(f for f in glob.glob(os.path.join(c.CLIPS,'*.mp4')) if c.find_meta(f)[2]['id']==m['id'])
        c.retag(f,c.find_meta(f),next(g for g in c.GAMES if g[1]=='Minecraft'),'x'); off,_,n=c.find_meta(f); n['edited']=1
        with open(f,'r+b') as h: h.seek(off); h.write(c.box(n)); h.truncate()
        c.restore(); self.assertEqual(c.find_meta(f)[2],{**m,'edited':1}); self.assertEqual(c.restore(),(0,0))
    def test_song_with_cover_is_not_video(self):
        p=lambda n: os.path.join(self.src,n); c.ff(['-f','lavfi','-i','sine=d=3','-i',p('still.png'),'-map','0','-map','1','-disposition:v','attached_pic',p('song.mp3')])
        ok,bad,m,_=self.run_one('song.mp3'); self.assertEqual((ok,m),(0,None)); self.assertIn('no video',bad[0])
    def test_network_is_blocked(self):
        s=socket.create_server(('127.0.0.1',0)); s.settimeout(1); f=os.path.join(self.src,'trap.m3u8')
        pathlib.Path(f).write_text(f'#EXTM3U\n#EXT-X-TARGETDURATION:5\n#EXTINF:5,\nhttp://127.0.0.1:{s.getsockname()[1]}/a.ts\n#EXT-X-ENDLIST\n')
        self.assertEqual(self.run_one('trap.m3u8')[0],0)
        with s: self.assertRaises(TimeoutError,s.accept)
    def test_stop(self):
        tmp=set(glob.glob(os.path.join(tempfile.gettempdir(),'*.m[pk][4v]'))); t=threading.Timer(.4,c.stop); big=os.path.join(self.src,'big.mp4')
        c.ff(['-f','lavfi','-i','testsrc2=s=1920x1080:r=60:d=40','-c:v','libx264','-preset','ultrafast',big]); t.start()
        try: ok,bad,m,_=self.run_one('big.mp4')
        finally: c.STOP=False
        self.assertEqual((ok,bad,m),(0,[],None)); self.assertIsNotNone(c.PROC.poll()); self.assertEqual(set(glob.glob(os.path.join(tempfile.gettempdir(),'*.m[pk][4v]')))-tmp,set())
    def test_folder_with_brackets_finds_user(self):
        old=c.CLIPS; d=os.path.join(self.src,'Clips [my]'); os.makedirs(d); c.use_clips(d)
        try:
            m=self.run_one('silent.mkv')[2]; m['users']=['1'*18]
            with open(os.path.join(d,'x.mp4'),'wb') as h: h.write(c.box(m))
            self.assertEqual(c.my_id(),['1'*18])
            m['users']=['1'*18,'2'*18]
            with open(os.path.join(d,'x.mp4'),'wb') as h: h.write(c.box(m))
            self.assertEqual(c.my_id(),[])  # two people, one clip: unclear
        finally: c.use_clips(old)
    def test_chosen_folder(self):
        keep=c.CLIPS,c.SET,c.APP,c.videos_dir; v=os.path.join(self.src,'v'); d=os.path.join(self.src,'mine'); os.makedirs(os.path.join(v,'Discord Clips')); os.makedirs(d)
        try:
            c.APP=os.path.join(self.src,'cfg'); c.SET=os.path.join(c.APP,'settings.json'); c.videos_dir=lambda: v
            self.assertTrue(c.find_clips()); self.assertEqual(c.CLIPS,os.path.join(v,'Discord Clips'))
            c.use_clips(d,True); self.assertTrue(c.find_clips()); self.assertEqual(c.CLIPS,d)
            os.rmdir(d); self.assertFalse(c.find_clips())  # gone: ask, do not save to the default folder
        finally: _,c.SET,c.APP,c.videos_dir=keep; c.use_clips(keep[0])
    def clip(self,name='silent.mkv'):
        shutil.rmtree(c.BACK,ignore_errors=True); m=self.run_one(name)[2]; return next(f for f in glob.glob(os.path.join(c.CLIPS,'*.mp4')) if c.find_meta(f)[2]['id']==m['id'])
    def test_undo_after_interrupted_write(self):
        f=self.clip(); a=pathlib.Path(f).read_bytes(); off=c.find_meta(f)[0]
        for cut in (0,3,10,24,400):
            c.retag(f,c.find_meta(f),self.game,'a much longer title '*9)
            with open(f,'r+b') as h: h.truncate(off+cut)
            self.assertEqual(c.restore(),(1,0),cut); self.assertEqual(pathlib.Path(f).read_bytes(),a)
    def test_damaged_backup_does_not_block_others(self):
        f=self.clip(); a=pathlib.Path(f).read_bytes(); off=c.find_meta(f)[0]; os.makedirs(c.BACK); bad=os.path.join(c.BACK,f'aaa.mp4@{off}.tail'); pathlib.Path(bad).write_bytes(b'')
        pathlib.Path(os.path.join(c.BACK,f'{os.path.basename(f)}@{off}.tail')).write_bytes(b'cut')
        c.retag(f,c.find_meta(f),self.game,'x'); self.assertEqual(c.restore(),(1,1)); self.assertEqual(pathlib.Path(f).read_bytes(),a); self.assertEqual(c.restore(),(0,0))
    def test_same_name_in_two_folders(self):
        f=self.clip(); d=os.path.join(c.CLIPS,'copy'); os.makedirs(d); g=shutil.copy(f,d); a=pathlib.Path(f).read_bytes(); m=c.find_meta(g); m[2]['name']='other'; c.write_tag(g,m[0],c.box(m[2])); b=pathlib.Path(g).read_bytes()
        for x in (f,g): c.retag(x,c.find_meta(x),self.game,'x')
        self.assertEqual(c.restore(),(2,0)); self.assertEqual((pathlib.Path(f).read_bytes(),pathlib.Path(g).read_bytes()),(a,b)); shutil.rmtree(d)
    def test_undo_keeps_later_title(self):
        f=self.clip(); game=c.find_meta(f)[2]['applicationName']; c.retag(f,c.find_meta(f),next(g for g in c.GAMES if g[1]=='Minecraft'),'x'); off,_,m=c.find_meta(f); m['name']='from Discord'; c.write_tag(f,off,c.box(m))
        self.assertEqual(c.restore(),(1,0)); m=c.find_meta(f)[2]; self.assertEqual((m['applicationName'],m['name']),(game,'from Discord'))
    def test_failed_copy_leaves_nothing(self):
        f=self.clip(); out=os.path.join(self.src,'far.mp4'); os.replace(f,out); os.chmod(out,0o444); old=set(os.listdir(c.CLIPS)); real=os.replace
        def full(*a): raise OSError(28,'No space left')
        try:
            os.replace=full; ok,bad,_,_=self.run_one('far.mp4'); self.assertEqual(ok,0); self.assertIn('disk is full',bad[0]); ok,bad,_,_=self.run_one('silent.mkv'); self.assertEqual(ok,0)
        finally: os.replace=real
        self.assertEqual(set(os.listdir(c.CLIPS)),old); self.assertEqual(self.run_one('far.mp4')[0],1); os.chmod(out,0o666)
    def test_stop_skips_waiting_files(self):
        f=self.clip(); a=pathlib.Path(f).read_bytes(); c.STOP=True
        try: self.assertEqual(app.work([f,f],self.game,'x',0,lambda m:None),(0,[]))
        finally: c.STOP=False
        self.assertEqual(pathlib.Path(f).read_bytes(),a)
    def test_network_share_is_blocked(self):
        share='//localhost/'+self.src.replace(':','$').replace(chr(92),'/'); c.ff(['-f','lavfi','-i','testsrc2=s=64x64:d=2','-c:v','libx264','-f','mpegts',os.path.join(self.src,'a.ts')])
        text='#EXTM3U\n#EXT-X-TARGETDURATION:5\n#EXTINF:2,\n'+share+'/a.ts\n#EXT-X-ENDLIST\n'
        for n in ('share.m3u8','share.mp4'):
            pathlib.Path(os.path.join(self.src,n)).write_text(text,encoding='utf8'); self.assertEqual(c.probe(os.path.join(self.src,n)),(0,[]))
        self.assertEqual(c.probe(os.path.join(self.src,'a.ts'))[1],['video'])
    def test_odd_metadata(self):
        f=os.path.join(c.CLIPS,'odd.mp4')
        for j in (b'[]',b'{"users":5}',b'{"users":[["a"]]}',b'nonsense',b'{"users":["\\ud800"]}',b'['*200000):
            pathlib.Path(f).write_bytes(c.struct.pack('>I4s',24+len(j),b'uuid')+c.UID+j); c.my_id()
        pathlib.Path(f).write_bytes(c.struct.pack('>I4s',1,b'uuid')); self.assertIsNone(c.find_meta(f)); os.remove(f)
        keep=c.SET; c.SET=os.path.join(self.src,'s.json')
        for j in ('[]','{"clips":null}','nonsense'): pathlib.Path(c.SET).write_text(j); c.videos_dir_old=c.videos_dir; c.videos_dir=lambda: os.path.dirname(c.CLIPS); self.assertTrue(c.find_clips()); c.videos_dir=c.videos_dir_old
        c.SET=keep
    def test_long_gif_is_capped(self):
        c.ff(['-f','lavfi','-i','testsrc2=s=1600x900:r=1:d=150',os.path.join(self.src,'long.gif')]); self.assertAlmostEqual(self.run_one('long.gif')[2]['length'],120000,delta=1500)
    def test_game_list_update(self):
        old={'favorites':['Exit'],'games':[['1'*18,'Exit'],['2'*18,'Old hentai']]}; new=[{'id':'1'*18,'name':'Exit'},{'id':'2'*18,'name':'Old hentai'},{'id':'3'*18,'name':'SCUM'},{'id':'4'*18,'name':'New hentai'}]
        self.assertEqual([g[1] for g in update_games.merge(old,new)['games']],['Exit','Old hentai','SCUM'])
        for bad in (new[:1],new[1:],[{**new[0],'icon_hash':'x'}]+new[1:]): self.assertRaises(ValueError,update_games.merge,old,bad)
    def test_retag_twice_and_failed_retag(self):
        f=self.clip(); a=pathlib.Path(f).read_bytes(); mine=next(g for g in c.GAMES if g[1]=='Minecraft'); t=os.path.getmtime(f)
        for g,n in ((mine,'a long title here'),(self.game,'x'),(mine,'y')): c.retag(f,c.find_meta(f),g,n)
        self.assertEqual(c.restore(),(1,0)); self.assertEqual(pathlib.Path(f).read_bytes(),a); self.assertEqual(os.path.getmtime(f),t)
        c.retag(f,c.find_meta(f),mine,'x'); os.chmod(f,0o444)
        self.assertRaises(PermissionError,c.retag,f,c.find_meta(f),self.game,'z'); self.assertEqual(c.restore(),(0,1)); os.chmod(f,0o666)
        self.assertEqual(c.restore(),(1,0)); self.assertEqual(pathlib.Path(f).read_bytes(),a); self.assertEqual([x for _,_,n in os.walk(c.BACK) for x in n],[])
    def test_undo_of_moved_clip(self):
        f=self.clip(); a=pathlib.Path(f).read_bytes(); mine=next(g for g in c.GAMES if g[1]=='Minecraft'); d=os.path.join(c.CLIPS,'moved'); os.makedirs(d); g=os.path.join(d,os.path.basename(f))
        c.retag(f,c.find_meta(f),mine,'one'); os.replace(f,g); c.time.sleep(.05); c.retag(g,c.find_meta(g),self.game,'two')
        self.assertEqual(c.restore(),(1,0)); self.assertEqual(pathlib.Path(g).read_bytes(),a)
    def test_undo_keeps_title_added_later(self):
        f=self.clip(); off,_,m=c.find_meta(f); del m['name']; c.write_tag(f,off,c.box(m)); c.retag(f,c.find_meta(f),self.game); m=c.find_meta(f)[2]; m['name']='later'; c.write_tag(f,off,c.box(m)); c.restore(); self.assertEqual(c.find_meta(f)[2]['name'],'later')
    def test_formats(self):
        v=['-f','lavfi','-i','testsrc2=s=160x120:r=10:d=1.5']; H=['-c:v','libx264','-preset','ultrafast']
        for x,o in (('mov',H),('avi',['-c:v','mpeg4']),('webm',['-c:v','libvpx','-deadline','realtime']),('flv',['-c:v','flv1']),('ts',H),('mpg',['-r','25']),('wmv',['-c:v','wmv2']),('webp',['-c:v','libwebp_anim']),('apng',[])):
            c.ff(v+o+[os.path.join(self.src,'f.'+x)]); ok,bad,_,_=self.run_one('f.'+x); self.assertEqual((ok,bad),(1,[]),x)
    def test_quiet_process(self):
        seen=[]; real=c.subprocess.Popen
        def spy(cmd,**k): seen.append((cmd,k['creationflags'])); return real(cmd,**k)
        try: c.subprocess.Popen=spy; c.ff(['-f','lavfi','-i','testsrc2=d=1',os.path.join(self.src,'q.mp4')])
        finally: c.subprocess.Popen=real
        cmd,flags=seen[0]; self.assertTrue(flags&c.subprocess.BELOW_NORMAL_PRIORITY_CLASS); self.assertEqual(cmd.count('-threads'),2); self.assertEqual(cmd[cmd.index('-threads')+1],c.THREADS)
    def test_window(self):
        r=app.tk.Tk(); r.withdraw(); keep=c.CLIPS,c.SET,c.APP,c.videos_dir,app.filedialog.askdirectory; new=os.path.join(self.src,'picked'); os.makedirs(new)
        try:
            c.APP=os.path.join(self.src,'cfg2'); c.SET=os.path.join(c.APP,'settings.json'); c.videos_dir=lambda: os.path.join(self.src,'nowhere'); a=app.App(r); self.assertIn('Not found',a.path.cget('text'))
            app.filedialog.askdirectory=lambda **k: ''; self.assertFalse(a.folder()); self.assertEqual(a.msg[0],'No clips folder chosen')
            app.filedialog.askdirectory=lambda **k: new; self.assertTrue(a.folder()); self.assertEqual((c.CLIPS,a.msg[0]),(new,'Drop a video or GIF here'))
            a.take([os.path.join(self.src,'sound.mp4')]); a.lock(True); self.assertTrue(all(w.instate(['disabled']) for w in (a.go,a.undo,a.change,a.open))); a.lock(False); self.assertFalse(a.go.instate(['disabled']))
            a.close(); self.assertTrue(c.STOP)
        finally: c.STOP=False; _,c.SET,c.APP,c.videos_dir,app.filedialog.askdirectory=keep; c.use_clips(keep[0])
    def test_undo_never_touches_another_file(self):
        f=self.clip(); c.retag(f,c.find_meta(f),self.game,'x'); other=b'\\0'*(os.path.getsize(f)+99); pathlib.Path(f).write_bytes(other)
        self.assertEqual(c.restore(),(0,0)); self.assertEqual(pathlib.Path(f).read_bytes(),other); os.remove(f)
    def test_outside_clip_with_long_tag(self):
        f=self.clip(); off,_,m=c.find_meta(f); m['name']='long '*999; c.write_tag(f,off,c.box(m)); os.replace(f,os.path.join(self.src,'long.mp4')); self.assertEqual(self.run_one('long.mp4')[2]['name'],'\u3164')
    def test_whole_long_video(self):
        p=os.path.join(self.src,'hour.mp4'); c.ff(['-f','lavfi','-i','testsrc2=s=320x180:r=5:d=1500','-f','lavfi','-i','sine=440:d=1500','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-c:a','aac','-b:a','64k',p])
        self.assertEqual(c.can_copy(p),(True,True)); a=pathlib.Path(p).read_bytes(); m=self.run_one('hour.mp4')[2]; self.assertAlmostEqual(m['length'],1500000,delta=500); self.assertEqual(pathlib.Path(p).read_bytes(),a)
        f=next(f for f in glob.glob(os.path.join(c.CLIPS,'*.mp4')) if c.find_meta(f)[2]['id']==m['id']); h=lambda x: c.ff(['-i',x,'-map','0:v:0','-c','copy','-bsf:v','h264_mp4toannexb','-f','md5','-'])
        self.assertEqual(h(f),h(p)); self.assertEqual(c.probe(f)[1],['video']+['audio']*3)  # same picture data, no new encoding
        keep=c.MAX_LEN,c.MAX_SIZE,c.MAX_COPY
        try:
            c.MAX_LEN=600; self.assertAlmostEqual(self.run_one('hour.mp4')[2]['length'],600000,delta=500)
            c.MAX_LEN=300; c.MAX_SIZE=c.MAX_COPY=9_000_000; m=self.run_one('hour.mp4')[2]; f=next(f for f in glob.glob(os.path.join(c.CLIPS,'*.mp4')) if c.find_meta(f)[2]['id']==m['id'])
            c.ff(['-i',f,'-map','0:v:0','-map','0:a:0','-c','copy',p+'.up.mp4']); self.assertLess(os.path.getsize(p+'.up.mp4'),c.MAX_SIZE*1.05)
        finally: c.MAX_LEN,c.MAX_SIZE,c.MAX_COPY=keep
    def test_length(self):
        for start,length,want in ((0,2,2000),(1,2,2000),(3,99,2000),(0,0,5000)):
            old=set(glob.glob(os.path.join(c.CLIPS,'*'))); app.work([os.path.join(self.src,'sound.mp4')],self.game,'-',start,lambda m:None,length); f=(set(glob.glob(os.path.join(c.CLIPS,'*')))-old).pop()
            self.assertAlmostEqual(c.find_meta(f)[2]['length'],want,delta=120)
    def test_what_is_copied(self):
        H=['-c:v','libx264','-preset','ultrafast']; p=os.path.join(self.src,'fmt.mp4')
        for size,o,want in (('320x240',['-pix_fmt','yuv420p'],True),('320x240',['-pix_fmt','yuv444p'],False),('2560x1440',['-pix_fmt','yuv420p'],False),('320x240',['-pix_fmt','yuv420p','-vf','setsar=4/3'],False)):
            c.ff(['-f','lavfi','-i',f'testsrc2=s={size}:r=30:d=1',*H,*o,p]); self.assertEqual(c.can_copy(p)[0],want,(size,o))
        c.ff(['-f','lavfi','-i','testsrc2=s=320x240:r=120:d=1',*H,'-pix_fmt','yuv420p',p]); self.assertFalse(c.can_copy(p)[0])
        c.ff(['-f','lavfi','-i','testsrc2=s=320x240:d=1',*H,'-pix_fmt','yuv420p',p]); c.ff(['-display_rotation','90','-i',p,'-c','copy',p+'.r.mp4']); self.assertFalse(c.can_copy(p+'.r.mp4')[0])
    def test_no_space_for_long_video(self):
        real=c.shutil.disk_usage
        c.ff(['-f','lavfi','-i','testsrc2=s=64x64:r=1:d=200','-c:v','libx264',os.path.join(self.src,'l.mp4')])
        try: c.shutil.disk_usage=lambda d: type('U',(),{'free':1e6}); ok,bad,_,_=self.run_one('l.mp4')
        finally: c.shutil.disk_usage=real
        self.assertEqual(ok,0); self.assertIn('disk is full',bad[0])
    def test_clock(self): self.assertEqual([app.clock(x) for x in (5,3590,3600,5025)],['0:05','59:50','1:00:00','1:23:45'])
    def test_time(self):
        self.assertEqual([app.seconds(x) for x in ('','75','1:15','0:00')],[0,75,75,0]); self.assertRaises(ValueError,app.seconds,'abc')

if __name__=='__main__': unittest.main(verbosity=1)
