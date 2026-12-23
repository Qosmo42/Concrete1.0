"""The mind. For each hand: what it expects to gain from using it on a picture that looks like this, learned from what happened.
Plus the Taipumus habit trace: how practised each hand is. It leans toward practised hands by trust * habit and never changes what a hand does."""
import json
import numpy as np
class Mind:
    def __init__(s,hands,dim,trust=0.,half=30.,seed=0,hope=4.,spread=6.,noise=6.):
        s.hands=list(hands);K,D=len(s.hands),dim+1;s.trust,s.half=trust,half;s.noise=noise;s.A=np.stack([np.eye(D)/spread**2]*K);s.b=np.zeros((K,D));s.b[:,0]=hope/spread**2
        s.F=np.zeros(K);s.g=np.random.default_rng(seed);s.age=0
    @staticmethod
    def x(phi):return np.r_[1.,phi]
    def expect(s,phi):
        """Expected gain of each hand, and how unsure it is."""
        C=np.linalg.inv(s.A);x=s.x(phi);return np.einsum("kij,kj,i->k",C,s.b,x),np.sqrt(np.einsum("i,kij,j->k",x,C,x))
    def choose(s,phi,curious=1.,skip=()):
        """-> (hand index or None for 'leave it', expected, pull)."""
        C=np.linalg.inv(s.A);x=s.x(phi);m=np.einsum("kij,kj->ki",C,s.b);e=m@x;sd=np.sqrt(np.einsum("i,kij,j->k",x,C,x))
        draw=e+curious*sd*s.g.normal(size=len(e));pull=draw+s.trust*s.F;pull[list(skip)]=-1e9;k=int(pull.argmax())
        # habit decides which hand; whether to act at all is judged without it
        return (k if draw[k]>0 else None),e,pull
    def learn(s,phi,k,gain):
        x=s.x(phi);s.A[k]+=np.outer(x,x)/s.noise**2;s.b[k]+=x*gain/s.noise**2
    def practise(s,k):
        r=.5**(1/s.half);s.F*=r;s.age+=1
        if k is not None:s.F[k]+=1-r
    def dump(s):return dict(hands=s.hands,A=s.A.tolist(),b=s.b.tolist(),F=s.F.tolist(),trust=s.trust,half=s.half,noise=s.noise,age=s.age)
    @classmethod
    def load(c,d,seed=0):
        m=c(d["hands"],len(d["b"][0])-1,d["trust"],d["half"],seed,noise=d["noise"]);m.A,m.b,m.F,m.age=np.array(d["A"]),np.array(d["b"]),np.array(d["F"]),d["age"];return m
