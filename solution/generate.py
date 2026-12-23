"""Generate two independent synthetic sets. No benchmark path is accepted."""
import argparse
import concurrent.futures
import json
from pathlib import Path
import subprocess
import tempfile


def generate(out, groups=640, jobs=6, courses=False):
    out.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=out) as tmp:
        def shard(pair):
            kind, part = pair
            with (Path(tmp)/f'{kind}-{part}').open('w') as f:
                subprocess.run(['node', str(Path(__file__).with_name('courses.mjs' if courses else 'synthesize.mjs')),
                                kind, str(part), str(jobs), str(groups)], stdout=f, check=True)
            print(f"{kind} part {part+1}/{jobs}", flush=True)

        with concurrent.futures.ThreadPoolExecutor(max_workers=jobs) as pool:
            list(pool.map(shard, [(k, j) for j in range(jobs) for k in ('rc','ln')]))
        for kind in ('rc','ln'):
            rows = [json.loads(line) for p in Path(tmp).glob(kind+'-*')
                    for line in p.read_text().splitlines()]
            rows.sort(key=lambda r:(r['id'],r['count']))
            if len(rows)!=groups*(3 if courses else 5):
                raise ValueError("Incomplete set")
            with (out/(kind+'.jsonl')).open('w') as f:
                for item in rows:
                    print(json.dumps(item,separators=(',',':')),file=f)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('out',type=Path)
    ap.add_argument('--groups',type=int,default=640)
    ap.add_argument('--jobs',type=int,default=6)
    ap.add_argument('--courses',action='store_true')
    generate(**vars(ap.parse_args()))
