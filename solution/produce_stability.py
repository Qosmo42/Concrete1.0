"""Build separate RC and LN sets from synthetic grids, never from a benchmark."""
import argparse
import base64
import json
from pathlib import Path
import subprocess
import concurrent.futures
import multiprocessing
from dual import endpoints,covariates
import trees


def shard(args):
    index,jobs,groups=args
    expert=trees.create()
    cmd=['node',str(Path(__file__).with_name('triples.mjs')),str(index),str(jobs),str(groups)]
    records=[]
    with subprocess.Popen(cmd,stdout=subprocess.PIPE) as process:
        try:
            for line in process.stdout:
                example=json.loads(line)
                f=example.pop('f')
                text=example.pop('text')
                value=None
                if example['kind']=='rc':
                    chart=trees.parse(base64.b64decode(text).decode('utf-8'))
                    if not chart.is_supported_rice_hybrid:
                        raise ValueError('Generated unsupported chart')
                    value=trees.predict(expert,chart)
                a,b=endpoints(f,value)
                records.append({**example,'a':a,'b':b,'x':covariates(f)})
            if process.wait()!=0:
                raise RuntimeError('Synthetic generator failed')
        except BaseException:
            process.terminate()
            raise
    print('Finished part',index+1,flush=True)
    return records


def produce(out,jobs,groups):
    out.mkdir(parents=True,exist_ok=True)
    with concurrent.futures.ProcessPoolExecutor(max_workers=jobs,
          mp_context=multiprocessing.get_context('spawn')) as pool:
        batches=list(pool.map(shard,[(i,jobs,groups) for i in range(jobs)]))
    for mode in ['rc','ln']:
        records=[r for batch in batches for r in batch if r['kind']==mode]
        records.sort(key=lambda r:(r['id'],r['view']))
        if len(records)!=groups*3:
            raise ValueError("Incomplete generated data")
        with (out/(mode+'.jsonl')).open('w') as f:
            for row in records:
                print(json.dumps(row,separators=(',',':')),file=f)


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('out',type=Path)
    p.add_argument('--jobs',type=int,default=4)
    p.add_argument('--groups',type=int,default=320)
    produce(**vars(p.parse_args()))
