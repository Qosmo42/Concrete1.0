"""Run actual rigid-body experiments and export a portable replay."""
import json
import base64
from pathlib import Path
import pymunk as pm

ROOT = Path(__file__).resolve().parent


def simulate(scene, gravity=9.81, friction=.55, bounce=.15, hz=2000, duration=2):
    space = pm.Space()
    space.gravity = (0, -gravity)
    space.collision_slop = .00001  # 10 micrometres in this metre-scale world
    ground = scene['ground_m']
    for index, (a,b) in enumerate([scene['ramp_m'], *zip(ground,ground[1:])]):
        wall = pm.Segment(space.static_body, a, b, 0)
        wall.friction = wall.elasticity = 1
        wall.collision_type = 2 if index == 0 else 3
        space.add(wall)

    radius = scene['ball']['radius_m']
    mass = .02
    disk = pm.Body(mass, pm.moment_for_circle(mass, 0, radius))
    disk.position = scene['ball']['center_m']
    shape = pm.Circle(disk, radius)
    shape.friction, shape.elasticity = friction, bounce
    shape.collision_type = 1
    space.add(disk, shape)

    events = {}
    def begin(arbiter, space, data):
        kind = arbiter.shapes[1].collision_type
        events.setdefault('ramp' if kind == 2 else 'ground', step/hz)

    for kind in (2,3):
        space.on_collision(1, kind, begin=begin)
    frames = []
    for step in range(round(duration*hz)+1):
        if step:
            space.step(1/hz)
        if step % max(1,hz//2000) == 0:
            frames.append([round(v,7) for v in (step/hz, *disk.position,
                           disk.angle, disk.velocity.length, disk.angular_velocity)])
            if disk.position.x >= ground[-1][0]:
                break
    return dict(frames=frames, events=events, g=gravity, mu=friction, e=bounce)


def load():
    scenes = json.loads((ROOT/'day4_results/scenes.json').read_text())['scenes']
    return next((name,s) for name,s in scenes.items() if 'ball' in s and 'ground_m' in s)


if __name__ == '__main__':
    name, scene = load()
    runs = {'Earth':simulate(scene), 'Low gravity':simulate(scene,gravity=1.62),
            'Smooth':simulate(scene,friction=0), 'Bouncy':simulate(scene,bounce=.75)}
    for label, run in runs.items():
        print(label,run['events'],run['frames'][-1])
    out = ROOT/'day5_results'
    out.mkdir(exist_ok=True)
    data = dict(scene=scene, runs=runs, name=name,
                size=json.loads((ROOT/'day3_results/geometry.json').read_text())[name]['size_wh'])
    (out/'runs.json').write_text(json.dumps(data))
    photo = ROOT/'photos'/Path(name).name
    data['src'] = 'data:image/'+('png' if photo.suffix.lower()=='.png' else 'jpeg')+';base64,'+base64.b64encode(photo.read_bytes()).decode()
    template = (ROOT/'player.html.in').read_text(encoding='utf8')
    (out/'play.html').write_text(template.replace('MODEL_DATA',json.dumps(data).replace('<',r'\u003c')),encoding='utf8')


