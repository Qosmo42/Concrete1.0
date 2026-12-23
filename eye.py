"""The eye. Ten numbers a creature notices about a picture (SigLIP comparisons and simple pixel facts), and the teacher's ruler (DINOv2 + colour)."""
import numpy as np,torch
from PIL import Image
DEV="cuda" if torch.cuda.is_available() else "cpu"
PAIRS=(("a very dark photo","a bright daylight photo"),("a foggy hazy photo","a clear photo with clean air"),("a black and white photo","a colourful photo"),
 ("a blurry out of focus photo","a sharp detailed photo"),("an old scratched damaged photo","a clean undamaged photo"),("a snowy winter photo","a green summer photo"))
NAMES=("dark","foggy","grey","blurry","scratched","snowy","brightness","contrast","colour","detail")

def lab(img,n=48):
    import cv2
    a=np.asarray(img.convert("RGB").resize((n,n),Image.BOX),np.float32)/255;return cv2.cvtColor(a,cv2.COLOR_RGB2LAB)

class Eye:
    def __init__(s):
        from transformers import AutoImageProcessor,AutoModel,AutoTokenizer
        n="google/siglip-base-patch16-224";s.sp=AutoImageProcessor.from_pretrained(n,local_files_only=True);m=s.sm=AutoModel.from_pretrained(n,local_files_only=True).eval().to(DEV)
        tk=AutoTokenizer.from_pretrained(n,local_files_only=True);t=tk([x for p in PAIRS for x in p],padding="max_length",return_tensors="pt").to(DEV)
        with torch.no_grad():s.t=s._u(m.get_text_features(**t)).view(len(PAIRS),2,-1)
        n="facebook/dinov2-base";s.dm=AutoModel.from_pretrained(n,local_files_only=True).eval().to(DEV)
    @staticmethod
    def _u(o):return torch.nn.functional.normalize((o if torch.is_tensor(o) else o.pooler_output).float(),dim=-1)
    @torch.no_grad()
    def see(s,img):
        e=s._u(s.sm.get_image_features(**s.sp(images=img,return_tensors="pt").to(DEV)))[0];d=((s.t[:,0]-s.t[:,1])@e).cpu().numpy()*100
        L=lab(img);g=np.asarray(img.convert("L").resize((384,384)),np.float32);k=np.log1p(np.abs(4*g[1:-1,1:-1]-g[2:,1:-1]-g[:-2,1:-1]-g[1:-1,2:]-g[1:-1,:-2]).mean())
        return np.r_[d,L[...,0].mean()/10,L[...,0].std()/10,np.hypot(L[...,1],L[...,2]).mean()/10,k]
    @torch.no_grad()
    def _dino(s,img):
        a=torch.tensor(np.asarray(img.convert("RGB").resize((224,224),Image.BICUBIC)),dtype=torch.float32,device=DEV).permute(2,0,1)/255
        m=torch.tensor([.485,.456,.406],device=DEV)[:,None,None];d=torch.tensor([.229,.224,.225],device=DEV)[:,None,None]
        return torch.nn.functional.normalize(s.dm(pixel_values=((a-m)/d)[None]).last_hidden_state[0,1:],dim=-1)
    def apart(s,a,b):
        """0 = the same picture. Half is what is where (DINOv2 patches), half is light and colour (Lab)."""
        return float(50*(1-(s._dino(a)*s._dino(b)).sum(-1).mean().item())+50*min(1,np.linalg.norm(lab(a)-lab(b),axis=-1).mean()/60))
