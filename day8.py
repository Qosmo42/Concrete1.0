"""Local-only browser lab. No uploads written to disk."""
import base64, json, math, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import cv2
import numpy as np
from day2 import preprocess, ROOT
from day3 import detect
from day4 import reconstruct
from day5 import simulate
from forecast import forecast

LIMITS = dict(angle=(15,40), length=(12,24), radius=(8,16), gravity=(3,12),
              friction=(0,.9), bounce=(0,.6), release=(15,35), lift=(5,35))


def analyze(blob):
    gray=cv2.imdecode(np.frombuffer(blob,np.uint8),0)
    if gray is None:
        raise ValueError('Use a JPEG or PNG photograph.')
    stages,_,_=preprocess(gray)
    geo,edges=detect(stages[-1])
    if 'ramp' not in geo:
        raise ValueError('No descending ramp found. Crop closer or use Sketch.')
    s=reconstruct(geo,13)
    params=dict(angle=-s['angle_deg'],length=13,radius=12,release=25,lift=15)
    note='Assumed 13 cm ramp. Ground extended horizontally for comparison.'
    if s.get('contact',{}).get('status')=='face':
        params.update(radius=s['ball']['radius_m']*1000,
                      release=100*(1-s['contact']['point_m'][0]/s['ramp_m'][0][0]),
                      lift=s['contact']['drop_m']*1000)
    else:
        note+=' No usable ball detected. Added a sample disk.'
    def png(a):
        return 'data:image/png;base64,'+base64.b64encode(cv2.imencode('.png',a)[1]).decode()
    overlay=cv2.cvtColor(stages[0],cv2.COLOR_GRAY2BGR)
    for k in ('ground','ramp'):
        if k in geo:
            cv2.line(overlay,*geo[k],(45,110,255),5)
    if 'ball' in geo:
        x,y,r=geo['ball']
        cv2.circle(overlay,(x,y),r,(65,170,0),5)
    return dict(params=params,note=note,images=list(map(png,[stages[0],stages[3],stages[4],edges,overlay])))


def compare(p):
    values=[float(p[k]) for k in LIMITS]
    for v,(lo,hi) in zip(values,[(5,70),(5,40),(2,30),(1,20),(0,1),(0,1),(0,80),(1,100)]):
        if not lo<=v<=hi:
            raise ValueError('Geometry outside supported limits. Adjust the drawing.')
    angle,L,r,g,mu,e,f,h=values
    L,r,f,h=L/100,r/1000,f/100,h/1000
    a=math.radians(angle)
    A=(-L*math.cos(a),L*math.sin(a))
    x=A[0]*(1-f)+r*math.sin(a)
    y=A[1]*(1-f)+r*math.cos(a)+h
    scene=dict(ramp_m=[A,(0,0)],ground_m=[(-.4,0),(0,0),(2,0)],
               ball=dict(center_m=(x,y),radius_m=r))
    times=np.arange(1,21)/50
    rows=[dict(angle_deg=angle,length_m=L,radius_m=r,gravity=g,friction=mu,
               elasticity=e,x0_m=x,y0_m=y,time_s=t) for t in times]
    pred=forecast(rows)
    run=simulate(scene,g,mu,e,duration=.4)
    frames=np.array(run['frames'])[::5]
    actual=frames[8::8,1:3]
    error=np.linalg.norm(pred-actual,axis=1)*1000
    return dict(A=A,r=r,frames=frames[:,:4].tolist(),pred=pred.tolist(),errors=error.tolist(),
                events=run['events'],outside=[k for v,(k,(lo,hi)) in zip(values,LIMITS.items()) if not lo<=v<=hi])


def example():
    photo = ROOT/'photos/03_scene.jpeg'
    if photo.exists():
        return analyze(photo.read_bytes())
    image = np.full((700, 1000), 255, np.uint8)
    cv2.line(image,(130,305),(730,555),0,5)
    cv2.line(image,(730,555),(960,555),0,5)
    cv2.circle(image,(300,211),60,0,5)
    result = analyze(cv2.imencode('.png',image)[1].tobytes())
    result['note'] = 'Generated example. ' + result['note']
    return result



class Handler(BaseHTTPRequestHandler):
    def send(self,data,mime='application/json',status=200):
        if isinstance(data,dict):
            data=json.dumps(data,allow_nan=False).encode()
        self.send_response(status)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path=='/studio.js':
            return self.send((ROOT/'studio.js').read_bytes(),'text/javascript; charset=utf-8')
        if self.path=='/':
            return self.send((ROOT/'studio.html').read_bytes(),'text/html; charset=utf-8')
        self.send_error(404)

    def do_POST(self):
        try:
            if self.headers.get('X-Genesis')!='1':
                return self.send_error(403)
            n=int(self.headers.get('Content-Length',0))
            if not 0<=n<=12000000:
                raise ValueError('Choose a photo under 12 MB.')
            body=self.rfile.read(n)
            if self.path=='/run':
                result=compare(json.loads(body))
            elif self.path=='/photo':
                result=analyze(body)
            elif self.path=='/example':
                result=example()
            else:
                return self.send_error(404)
            self.send(result)
        except (ValueError,KeyError,TypeError,cv2.error,OSError,IndexError) as exc:
            self.send(dict(error=str(exc)),status=400)


if __name__=='__main__':
    import sys
    server=ThreadingHTTPServer(('127.0.0.1',8765 if '--quiet' in sys.argv else 0),Handler)
    url = f'http://127.0.0.1:{server.server_port}/'
    print('Genesis Lite',url,'Ctrl+C to stop',flush=True)
    if '--quiet' not in sys.argv:
        webbrowser.open(url)
    server.serve_forever()




