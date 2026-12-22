"""Convert resized pixel geometry to local SI coordinates and build an offline lab."""
import argparse
import base64
import json
from math import atan2, degrees, dist, isfinite, sqrt
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def world(point, origin, scale):
    return [(point[0]-origin[0])/scale, (origin[1]-point[1])/scale]


def first_contact(start, end, center, radius):
    """Vertical fall onto the interior of a straight, zero-thickness segment."""
    length = dist(start, end)
    dx, dy = end[0]-start[0], end[1]-start[1]
    if dx <= 0 or radius <= 0:
        raise ValueError("Expected a left-to-right ramp and positive radius")
    # Rotate the unit direction 90 degrees to get the upward normal.
    nx, ny = -dy/length, dx/length
    x, y = center
    gap = (x-start[0])*nx + (y-start[1])*ny - radius
    drop = gap/ny
    hit = [x-radius*nx, y-drop-radius*ny]
    if not start[0] <= hit[0] <= end[0]:
        return dict(status="outside_face")
    if drop < -1e-10:
        return dict(status="not_clear")
    drop = max(0, drop)
    return dict(status="face", gap_m=max(0,gap), drop_m=drop,
                center_m=[x,y-drop], point_m=hit, seconds=sqrt(2*drop/9.81))


def reconstruct(data, length_cm=13):
    a, b = data["ramp"]
    if not isfinite(length_cm) or length_cm <= 0 or b[0] <= a[0]:
        raise ValueError("Expected a positive reference length and left-to-right ramp")
    scale = dist(a,b)/(length_cm/100)
    start, end = world(a,b,scale), world(b,b,scale)
    scene = dict(origin_px=b, pixels_per_m=scale, ramp_m=[start,end],
                 angle_deg=degrees(atan2(-start[1],-start[0])))
    if "ground" in data:
        # Make both static segments share an exact vertex at the measured junction.
        scene["ground_m"] = [world(data["ground"][0],b,scale), end,
                             world(data["ground"][1],b,scale)]
    if "ball" in data:
        x,y,r = data["ball"]
        center = world([x,y],b,scale)
        scene["ball"] = dict(center_m=center, radius_m=r/scale)
        scene["contact"] = first_contact(start,end,center,r/scale)
    return scene


def build(length_cm):
    raw = json.loads((ROOT/'day3_results/geometry.json').read_text())
    out = ROOT/'day4_results'
    out.mkdir(exist_ok=True)
    scenes, cards = {}, []
    for name,data in raw.items():
        if 'ramp' not in data:
            print('No ramp:', name)
            continue
        s = reconstruct(data,length_cm)
        scenes[name] = s
        photo = ROOT/'photos'/Path(name).name
        mime = 'png' if photo.suffix.lower()=='.png' else 'jpeg'
        src = 'data:image/'+mime+';base64,'+base64.b64encode(photo.read_bytes()).decode()
        cards.append(dict(name=name,src=src,raw=data,scene=s))
        print(name, round(s['pixels_per_m'],1), s.get('contact','ramp only'))
    if not cards:
        raise ValueError("Run day3.py on a ramp photo first")
    (out/'scenes.json').write_text(json.dumps(dict(reference_cm=length_cm,
        gravity_m_s2=9.81, scenes=scenes),indent=2))
    template = (ROOT/'viewer.html.in').read_text(encoding='utf-8')
    payload = json.dumps(cards).replace('<',r'\u003c')
    (out/'lab.html').write_text(template.replace('CARDS_HERE',payload),encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--length-cm',type=float,default=13)
    build(parser.parse_args().length_cm)
