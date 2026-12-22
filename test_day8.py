import unittest
import threading
import http.client
from day8 import Handler,ThreadingHTTPServer,compare,cv2,np,json


class Studio(unittest.TestCase):
    def test_http(self):
        with ThreadingHTTPServer(('127.0.0.1',0),Handler) as s:
            threading.Thread(target=s.serve_forever,daemon=True).start()
            def call(path,body=None):
                c=http.client.HTTPConnection(*s.server_address,timeout=8)
                c.request('GET' if body is None else 'POST',path,body,{'X-Genesis':'1'})
                response=c.getresponse()
                result=response.read()
                c.close()
                return response.status,result
            try:
                self.assertEqual(call('/')[0],200)
                self.assertEqual(call('/studio.js')[0],200)
                self.assertEqual(call('/photo',b'bad')[0],400)
                im=np.full((600,800),255,np.uint8)
                cv2.line(im,(100,200),(580,400),0,4)
                cv2.circle(im,(225,160),51,0,4)
                status,res=call('/photo',cv2.imencode('.png',im)[1].tobytes())
                self.assertEqual(status,200)
                params=json.loads(res)['params']
                params.update(gravity=9.81,friction=.55,bounce=.15)
                status,res=call('/run',json.dumps(params))
                self.assertEqual(status,200)
                d=json.loads(res)
                self.assertEqual(len(d['errors']),20)
                for i,(x,y) in enumerate(d['pred'],1):
                    t,a,b,_=d['frames'][8*i]
                    self.assertAlmostEqual(t,i/50)
                    self.assertAlmostEqual(d['errors'][i-1],1000*np.hypot(x-a,y-b))
                params['gravity']=1.62
                self.assertIn('gravity',compare(params)['outside'])
            finally:
                s.shutdown()
