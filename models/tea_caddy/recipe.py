from math import sin, tau
from tempfile import TemporaryDirectory
from pathlib import Path
import bpy
from shab_modeling import joint, part, lathe, material, texture, export


def build(directory):
    root = joint("TeaCaddy")
    clay = material("Glaze","#258581",roughness=.26,coat=.35)
    metal = material("Brass","#dea952",metallic=.7)
    paper = material("Printed lid","#ffffff")
    # Small packed textile pattern for testing image transport without external files.
    with TemporaryDirectory() as folder:
        path = Path(folder)/'weave.png'
        image = bpy.data.images.new("Weave",128,128)
        image.pixels[:] = [v for y in range(128) for x in range(128)
                           for v in ((.8,.53,.2,1) if sin(tau*x/16)*sin(tau*y/16)>0 else (.21,.048,.03,1))]
        image.save(filepath=str(path))
        texture(paper,color=path)
        bpy.data.images.remove(image)
    with part("Vessel",root,smooth_angle=.6) as g:
        lathe(g,[(.06,0),(.073,.008),(.076,.03),(.076,.14),(.072,.16),(.055,.177),(.055,.19)],clay,40)
        for z in (.019,.143):
            g.cylinder((0,0,z),(0,0,z+.004),.077,metal,40)
    cap = joint("Cap",root,(0,0,.184))
    with part("Cover",cap,smooth_angle=.6) as g:
        lathe(g,[(.06,0),(.062,.003),(.062,.022),(.059,.025)],metal,40)
        g.cylinder((0,0,.025),(0,0,.026),.053,paper,40)
    export(root,directory,budget=3000)
