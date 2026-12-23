"""The hands: FLUX.2 klein with a small set of fixed wordings.

Qwen3-4B reads every wording once and the result is cached in cache/words.pt. After that only FLUX and its VAE are loaded,
so the card is never swapped and an edit takes a few seconds."""
import time
from pathlib import Path
import torch
HERE=Path(__file__).parent;MODEL="black-forest-labs/FLUX.2-klein-4B";CACHE=HERE/"cache"
DEV="cuda" if torch.cuda.is_available() else "cpu"

def words(texts):
    """{text: embedding}. Only wordings not seen before wake Qwen up."""
    f=CACHE/"words.pt";have=torch.load(f) if f.exists() else {};new=[t for t in dict.fromkeys(texts) if t not in have]
    if new:
        from diffusers import Flux2KleinPipeline
        p=Flux2KleinPipeline.from_pretrained(MODEL,torch_dtype=torch.bfloat16,transformer=None,vae=None,local_files_only=True);p.text_encoder.to(DEV)
        with torch.no_grad():
            for t in new:have[t]=p.encode_prompt(t,device=DEV)[0][0].cpu()
        del p;torch.cuda.empty_cache();CACHE.mkdir(exist_ok=True);torch.save(have,f)
    return {t:have[t] for t in texts}

class Hands:
    def __init__(s,texts):
        s.w=words(texts)
        from diffusers import Flux2KleinPipeline
        s.p=Flux2KleinPipeline.from_pretrained(MODEL,torch_dtype=torch.bfloat16,text_encoder=None,tokenizer=None,local_files_only=True).to(DEV)
        s.p.set_progress_bar_config(disable=True);s.seconds=0.;s.n=0
    @torch.no_grad()
    def __call__(s,text,image=None,seed=0,size=512,steps=4):
        """No image: paint the words. With an image: apply the words to it."""
        t=time.time();w,h=(size,size) if image is None else image.size
        im=s.p(image=image,prompt_embeds=s.w[text][None].to(DEV),height=h,width=w,num_inference_steps=steps,guidance_scale=1.,generator=torch.Generator(DEV).manual_seed(seed)).images[0]
        s.seconds+=time.time()-t;s.n+=1;return im
