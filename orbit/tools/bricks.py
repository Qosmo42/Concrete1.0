"""Regenerate both tested ABS assemblies. Add + to a seed to force a fresh solve."""
from blocks_pack import export,mould,run,job,name,os,sys
from clutch_unload import study,indices

if __name__=='__main__':
    os.environ.setdefault('FINE_STEPS','3')
    models=mould.templates()
    for item in sys.argv[1:] or ['39','52']:
        key=int(item.lstrip('+'))
        tag={39:'I4',52:'K1'}[key]
        c=job(key,tag)
        cache=name(c,tag).with_suffix('.bin')
        if item.startswith('+') or not cache.is_file():run(c,tag)
        root=c.folder/'branches'
        def ready(j):
            f=root/(tag+str(j)+'.npz')
            return f.is_file() and f.stat().st_mtime>cache.stat().st_mtime
        if not all(ready(j) for j in indices(c,tag)):study(c,tag)
        export(c,tag,models)
