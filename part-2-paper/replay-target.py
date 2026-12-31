from study import *
sp.run('g++ -O3 -ffast-math sense.cpp -o sense'.split(),check=True)
def sense(k):
 j,i=k
 v=[0,15,36][j];n,c=layouts[v]
 return list(map(float,sp.check_output(['./sense','-'],input=' '.join(map(str,profile+list(test[i])+[c,51*n])).encode()).split()))
with cf.ThreadPoolExecutor(8) as pool:
 a=np.array(list(pool.map(sense,[(j,i) for j in range(3) for i in range(150)]))).reshape(3,150,-1)
np.save('target.npy',a)
print(a[:,:,2:].sum(1))
print(np.max(abs(a[:,:,:2]-np.load('study-paper.npz')['val'])))
for j,i in enumerate([15,36],1):run(i,test[65],'run20_%d'%j)
import extra
