from archive import *
id,seed=sys.argv[1:3]
source=ROOT/'triptych/can/verify.py'
path=BAKE/id/seed
d=json.loads((path/'parameters.json').read_text())
script=source.read_text().replace("Path(__file__).resolve().parents[2]/'proof/trio/can'",'Path('+repr(str(path))+')').replace('x[:,0]-12.9','x[:,0]-('+str(d['offset'])+')').replace('-35.1+1.24',"-"+str(d['die'])+"+1.24")
exec(compile(script,str(source),'exec'))
