from pathlib import Path
import os
from shab_modeling import joint, part, export, lathe
from shab_modeling.finish import bake_color, lods
from shab_modeling.kit import finishes


def build(directory):
    paint = finishes("shop_night")
    root = joint("Canisters")
    for i, surface in enumerate(['jarA','jarB','jarC']):
        with part(surface,root,((i-1)*.19,0,0),smooth_angle=.55) as g:
            h = .18 + .04*i
            lathe(g,[(.064,0),(.07,.01),(.073,.03),(.073,h-.03),(.069,h-.02),(.055,h)],paint(surface),48)
            g.cylinder((0,0,h),(0,0,h+.016),.058,paint('lid'),48)
    image = bake_color(list(root.children),512,3,backend=os.environ.get("SHAB_UV","blender"))
    report = export(root,directory)
    image.save(filepath=str(Path(directory)/'albedo.png'))
    low = lods(root,directory)
    assert report['triangles'] > low[0]['triangles'] > low[1]['triangles']
