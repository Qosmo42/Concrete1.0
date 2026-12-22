import glob,re
c,=glob.glob('/i*/*')
open(f'/out{c[3:-2]}out','w').write(str(sum(map(int,re.findall('took=(\d+)ms',open(c).read())))))