from splitting import *
import contextlib,io
for seed in map(int,sys.argv[1:]or [52,69]):
    b=Billet(seed).generate()
    for number,(speed,side,spin,floor,grip,bounce)in enumerate([
       (.803,.619,1.38,.674,.593,.169),(.733,.86,1.67,.77,.635,.243),(.88,.331,1.89,.72,.639,.235),
       (.715,.31,.86,.71,.582,.235),(.619,.645,1.78,.688,.569,.305),(.85,.66,1.562,.557,.58,.177),
       (.965,.416,2.73,.576,.531,.219),(.936,.89,3.12,.671,.458,.297),(.751,.764,2.486,.64,.55,.292),
       (.84,.516,2.61,.641,.642,.278),(.778,.62,3.526,.573,.49,.259),(.72,.628,1.68,.631,.665,.315)]):
        c,k=setup(b)
        with contextlib.redirect_stdout(io.StringIO()):
            release(b,c,k,speed,side,spin,floor,grip,bounce)
            poses=evolve(b,c,k)
            q=verify(b,c,k,poses)
        if q is None:print(seed,number,'lost');continue
        shift=[]
        for j in range(len(q)):
            vec=poses[-1,j,:3]
            n=b.normals[j]
            lateral=vec[0]*n[2]-vec[2]*n[0]
            u=Rotation.from_quat(poses[k:,j,3:]).apply([0.,1.,0.])
            hit=c.t[k+np.argmax(u[:,1]<0.)]
            shift.append([round(q[j]['radius']),round(lateral),round((hit-c.t[k])*1000)])
        print(seed,number,*shift,'rest',round(max(x['rest']for x in q),3),'gap',round(min(x['gap']for x in q),5),'floor',round(min(x['min']for x in q),3))
