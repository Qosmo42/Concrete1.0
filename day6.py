"""Predict disk centre from the initial setup and a requested time."""
import csv
import json
import random
from math import radians, sin, cos, isfinite
from day5 import ROOT, simulate

OUT = ROOT/'day6_data'
FEATURES = ['angle_deg','length_m','radius_m','gravity','friction','elasticity',
            'x0_m','y0_m','time_s']
TARGETS = ['x_m','y_m']
FIELDS = ['scene_id'] + FEATURES + TARGETS


def sample(rng):
    angle = rng.uniform(15, 40)
    length = rng.uniform(.12, .24)
    radius = rng.uniform(.008, .016)
    gravity = rng.uniform(3, 12)
    friction = rng.uniform(0, .9)
    elasticity = rng.uniform(0, .6)
    theta = radians(angle)
    a = (-length*cos(theta), length*sin(theta))
    # Choose a contact point 15–35% along the ramp, offset along
    # the upward unit normal by one radius, then lift vertically.
    fraction = rng.uniform(.15, .35)
    x = a[0]*(1-fraction) + radius*sin(theta)
    y = a[1]*(1-fraction) + radius*cos(theta) + rng.uniform(.005,.035)
    scene = dict(ramp_m=[a,(0,0)], ground_m=[(-.4,0),(0,0),(2,0)],
                 ball=dict(center_m=(x,y),radius_m=radius))
    return scene, (angle,length,radius,gravity,friction,elasticity,x,y)


def rows(i, rng):
    scene, features = sample(rng)
    run = simulate(scene,*features[3:6], hz=2000, duration=.4)
    if 'ramp' not in run['events'] or len(run['frames']) != 801:
        raise ValueError(f'Invalid trajectory {i}')
    for t,x,y,*_ in run['frames'][40::40]:
        yield (i,*features,t,x,y)


def generate(seed=42, n=1000):
    rng = random.Random(seed)
    ids = list(range(n))
    rng.shuffle(ids)
    splits = dict(train=ids[:7*n//10], validation=ids[7*n//10:85*n//100],
                  test=ids[85*n//100:])
    OUT.mkdir(exist_ok=True)
    for name, group in splits.items():
        with (OUT/f'{name}.csv').open('w',newline='') as file:
            writer = csv.writer(file)
            writer.writerow(FIELDS)
            for i in group:
                writer.writerows(rows(i,random.Random(f'{seed}:{i}')))
        print(name,len(group),'scenes',flush=True)
    (OUT/'schema.json').write_text(json.dumps(dict(seed=seed,scenes=n,features=FEATURES,
        targets=TARGETS,group='scene_id',physics_hz=2000,sample_hz=50),indent=2))


def audit():
    seen, setups = set(), set()
    for name in ['train','validation','test']:
        groups = {}
        with (OUT/f'{name}.csv').open() as file:
            reader = csv.reader(file)
            if next(reader) != FIELDS:
                raise ValueError('Schema mismatch')
            for row in reader:
                i, *setup, t, x, y = map(float,row)
                if len(row)!=len(FIELDS) or not all(map(isfinite,[i,*setup,t,x,y])):
                    raise ValueError('Invalid row')
                groups.setdefault(i,[]).append((tuple(setup),t))
        for i, records in groups.items():
            setup = records[0][0]
            if i in seen or setup in setups:
                raise ValueError('Repeated scene or initial conditions')
            if records != [(setup,k/50) for k in range(1,21)]:
                raise ValueError('Incomplete or inconsistent trajectory')
            seen.add(i)
            setups.add(setup)
        print(name,len(groups),'verified trajectories')
    if seen != set(range(json.loads((OUT/'schema.json').read_text())['scenes'])):
        raise ValueError('Missing scenes')


if __name__ == '__main__':
    generate()
    audit()
