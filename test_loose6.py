"""python3.13 -m unittest -v test_loose6   (no graphics card, no downloads)"""
import base64,io,json,tempfile,threading,time,unittest
from pathlib import Path
import numpy as np
from PIL import Image
from mind import Mind
from world import *
import loose6
class FakeHands:
    n=0
    def __call__(s,text,image=None,seed=0,size=64,**k):
        s.n+=1;g=np.random.default_rng(seed);return Image.fromarray(g.integers(0,255,(size,size,3),dtype=np.uint8)) if image is None else image.point(lambda v:min(255,v+9))
class FakeEye:
    def see(s,im):return np.full(10,np.asarray(im).mean()/100)
    def apart(s,a,b):return float(np.abs(np.asarray(a,float)-np.asarray(b,float)).mean())
def creature():
    d=Path(tempfile.mkdtemp());(d/"data").mkdir();json.dump(dict(mean=[0]*10,sd=[1]*10),open(d/"data/scale.json","w"))
    for w in loose6.TWINS:json.dump(Mind(MEND,10,trust=2).dump(),open(d/f"data/{w}.json","w"))
    c=loose6.Creature(FakeHands(),FakeEye(),64,d/"data",d/"runs");c.patience=.6;return c
class T(unittest.TestCase):
    def test_injuries_repeat_and_hurt(s):
        im=Image.fromarray(np.random.default_rng(0).integers(0,255,(96,96,3),dtype=np.uint8))
        for k in INJURIES[:5]:
            a,b=[np.asarray(injure(im,k,"x"),float) for _ in "ab"];s.assertTrue((a==b).all());s.assertGreater(np.abs(a-np.asarray(im)).mean(),1,k)
    def test_scratches_are_thin(s):
        im=Image.new("RGB",(384,384),(90,90,90))
        for i in range(60):
            a=np.asarray(injure(im,"scratch",str(i)))[...,0]!=90;s.assertLess(a.mean(1).max(),.3)
    def test_mind_learns_which_hand(s):
        g=np.random.default_rng(1);m=Mind("ab",1,seed=1)
        for _ in range(200):
            x=g.normal(size=1);k=m.choose(x)[0]
            if k is not None:m.learn(x,k,float(10*x[0]*(1 if k==0 else -1)))
        s.assertEqual(m.choose(np.array([1.]),0)[0],0);s.assertEqual(m.choose(np.array([-1.]),0)[0],1)
    def test_habit_tips_a_tie_but_never_makes_it_act(s):
        m=Mind("ab",1,trust=5,hope=3);m.F[:]=[0,1];s.assertEqual(m.choose(np.zeros(1),0)[0],1)
        m=Mind("ab",1,trust=5,hope=-3);m.F[:]=[0,1];s.assertIsNone(m.choose(np.zeros(1),0)[0])
    def test_habit_fades(s):
        m=Mind("ab",1,half=10)
        for _ in range(50):m.practise(0)
        a=m.F[0]
        for _ in range(10):m.practise(None)
        s.assertAlmostEqual(m.F[0],a/2)
    def test_dump_and_load(s):
        m=Mind("ab",2,trust=3);m.learn(np.ones(2),1,7);m.practise(1);n=Mind.load(json.loads(json.dumps(m.dump())));np.testing.assert_allclose(m.expect(np.ones(2))[0],n.expect(np.ones(2))[0]);np.testing.assert_allclose(m.F,n.F)
    def test_twins_round(s):
        c=creature();threading.Timer(.8,c.skip.set).start();c.twins();st=c.state();s.assertIsNotNone(st["original"]);s.assertTrue(all(st["twins"][w]["done"] for w in loose6.TWINS));s.assertTrue(list(c.runs.glob("*/diary.json")))
    def test_votes_teach_and_put_back(s):
        for v in (1,-1):
            c=creature();c.mode="imagine";m=c.minds["imagine"];b0=m.b.copy();stop=threading.Event()
            def vote():
                while not stop.is_set():
                    if c.st["waiting"]:c.act(dict(do="vote",v=v))
                    time.sleep(.02)
            threading.Thread(target=vote,daemon=True).start();threading.Timer(2.5,c.skip.set).start();c.imagine();stop.set();s.assertEqual(np.sign((m.b-b0)[:,0].sum()),v)
            s.assertEqual(len(c.st["imagine"]["strip"])==1,v<0)
    def test_own_photo_has_no_teacher(s):
        c=creature();b=io.BytesIO();Image.new("RGB",(300,200),(40,50,60)).save(b,"PNG");c.act(dict(do="photo",data="data:image/png;base64,"+base64.b64encode(b.getvalue()).decode()));s.assertEqual(max(c.inbox.size),64)
        a=c.minds["kaamos"].b.copy();c.skip.clear();threading.Timer(.8,c.skip.set).start();c.twins();np.testing.assert_array_equal(a,c.minds["kaamos"].b);s.assertIsNone(c.state()["original"])
    def test_it_names_the_real_reason(s):
        c=creature();m=c.minds["kaamos"];im=Image.new("RGB",(64,64));n=len(m.hands);m.choose=lambda *a:(1,np.array([9.,5,0,0,0,0]),np.zeros(n))
        m.trust=10;m.F=np.zeros(n);m.F[1]=.6;s.assertIn("habit",c.think("kaamos",im,1)[2]);m.F[:]=[.6,.6,0,0,0,0];s.assertIn("curious",c.think("kaamos",im,1)[2])
    def test_picture_numbers_are_not_reused_after_a_restart(s):
        a=creature().put(Image.new('RGB',(8,8)));time.sleep(1.1);s.assertGreater(creature().put(Image.new('RGB',(8,8))),a+900)
    def test_your_picture_follows_a_mode_change(s):
        c=creature();im=Image.new('RGB',(64,64));c.inbox=im;c.fresh();s.assertIsNone(c.inbox);c.act(dict(do='mode',mode='imagine'));s.assertIs(c.inbox,im)
    def test_swap_moves_habit_only(s):
        c=creature();a,b=[c.minds[w] for w in loose6.TWINS];a.F[0]=1;A=b.b.copy();c.act(dict(do="swap"));s.assertEqual((a.F[0],b.F[0]),(0,1));np.testing.assert_array_equal(A,b.b)
if __name__=="__main__":unittest.main()
