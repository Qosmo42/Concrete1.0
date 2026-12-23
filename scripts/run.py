#!/usr/bin/env python3
"""Lancement séquentiel, un JVM à la fois. Réinitialise UNIQUEMENT benchmark_a/c/d."""
import argparse, csv, json, os, re, subprocess, sys, threading, time, urllib.request, platform
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
SCENARIOS=[('READ-heavy','read-heavy',[50,100,200],600),('JOIN-filter','join-filter',[60,120],480),('MIXED','mixed',[50,100],600),('HEAVY-body','heavy-body',[30,60],480)]
PORT={'A':8081,'C':8083,'D':8084}
OPENER=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def fetch(url):
 with OPENER.open(url,timeout=4) as r:return r.read().decode()
def scrape(port,out):
 text=fetch(f'http://127.0.0.1:{port}/actuator/prometheus')
 names=['process_cpu_usage','jvm_memory_used_bytes','jvm_gc_pause_seconds_sum','jvm_threads_live_threads','hikaricp_connections_active','hikaricp_connections_max']
 metrics={}
 for line in text.splitlines():
  if line.startswith('#'):continue
  m=re.match(r'^([a-zA-Z_:][a-zA-Z0-9_:]*)(\{.*?\})?\s+([-+0-9.eE]+)(?:\s|$)',line)
  if not m or m.group(1) not in names:continue
  key,labels,val=m.groups()
  if key=='jvm_memory_used_bytes' and 'area="heap"' not in (labels or ''):continue
  metrics[key]=metrics.get(key,0.0)+float(val)
 return [int(time.time()*1000),*[metrics.get(k,'') for k in names]]
def wait_health(port,process):
 for _ in range(60):
  if process.poll() is not None:raise RuntimeError("Application arrêtée, voir app.log")
  try:
   if json.loads(fetch(f'http://127.0.0.1:{port}/actuator/health'))['status']=='UP':return
  except Exception:pass
  time.sleep(1)
 raise RuntimeError("Timeout health, vérifier app.log")
def reset(v,a):
 db='benchmark_'+v.lower()
 if a.pg_driver:
  subprocess.run(['java','-cp',str(Path(a.pg_driver).resolve()),str(ROOT/'scripts/DbInit.java'),a.jdbc_prefix,a.db_user,a.db_password,str(ROOT/'db'),v.lower()],check=True)
 else:
  subprocess.run(['docker','compose','exec','-T','postgres','psql','-U',a.db_user,'-d',db,'-v','ON_ERROR_STOP=1','-f','/benchmark-db/seed.sql'],cwd=ROOT,check=True)
def command(a,plan,variant,threads,ramp,duration,folder):
 jmx=ROOT/'jmeter'/(plan+'.jmx')
 token=os.environ.get('INFLUX_TOKEN')
 if token:
  import xml.etree.ElementTree as ET
  xml=ET.parse(jmx)
  for backend in xml.findall('.//BackendListener'):backend.set('enabled','true')
  target=folder/'monitoring-enabled.jmx';xml.write(target,encoding='UTF-8',xml_declaration=True);jmx=target
 params=[a.jmeter,'-n','-t',str(jmx),'-l',str(folder/'samples.jtl'),'-j',str(folder/'jmeter.log'),
   f'-Jhost=127.0.0.1',f'-Jport={PORT[variant]}',f'-Jvariant={variant}',f'-Jthreads={threads}',f'-Jramp={ramp}',f'-Jduration={duration}',
   f'-Jdata_dir={ROOT/"jmeter/data"}','-Jjmeter.save.saveservice.output_format=csv','-Jjmeter.save.saveservice.print_field_names=true']
 if token:params += [f'-Jinflux_token={token}',f'-Jinflux_url={os.environ.get("INFLUX_URL","http://localhost:8086/api/v2/write?org=perf&bucket=jmeter")}']
 return params
def environment(a):
 def output(cmd,pattern=None):
  try:
   lines=subprocess.check_output(cmd,stderr=subprocess.STDOUT,text=True,timeout=15).strip().splitlines()
   return next((l.strip() for l in lines if pattern and pattern in l),lines[0]) if lines else 'N/D'
  except Exception:return 'N/D'
 cpu=platform.processor() or 'N/D'
 try:cpu=next(l.split(':',1)[1].strip() for l in Path('/proc/cpuinfo').read_text().splitlines() if l.startswith('model name'))
 except (OSError,StopIteration):pass
 try:ram=f'{int(os.sysconf("SC_PHYS_PAGES"))*int(os.sysconf("SC_PAGE_SIZE"))/1024**3:.2f} GiB'
 except (AttributeError,ValueError,OSError):ram='N/D'
 return {'CPU':cpu,'Cœurs logiques':os.cpu_count(),'RAM':ram,'OS / Kernel':platform.platform(),
 'Java':output(['java','-version']),'Docker':output(['docker','--version']),'Compose':output(['docker','compose','version']),
 'PostgreSQL':('Cluster local ; noter la version effective' if a.pg_driver else output(['docker','compose','exec','-T','postgres','psql','-V'])),
 'JMeter':output([a.jmeter,'--version'],'Version '),
 'Monitoring':'Actuator Prometheus collecté directement ; état Grafana/Prometheus/InfluxDB externe à vérifier',
 'JVM':'-Xms512m -Xmx512m -XX:+UseG1GC -Duser.timezone=UTC','HikariCP':'min=5, max=20, timeout=30000 ms'}
def main():
 p=argparse.ArgumentParser()
 p.add_argument('--variants',nargs='+',choices=['A','C','D'],default=['A','C','D'])
 p.add_argument('--scenario',choices=[x[0] for x in SCENARIOS],help='Limiter à un scénario')
 p.add_argument('--smoke',action='store_true',help='2 threads, ramp-up 1s, 7s au total (validation seulement)')
 p.add_argument('--output',default='results/full')
 p.add_argument('--jmeter',default='jmeter')
 p.add_argument('--jdbc-prefix',default='jdbc:postgresql://127.0.0.1:5432/')
 p.add_argument('--pg-driver',help='JAR JDBC PostgreSQL si PostgreSQL local hors Docker')
 p.add_argument('--db-user',default=os.environ.get('DB_USER','perf'))
 p.add_argument('--db-password',default=os.environ.get('DB_PASSWORD','perf'))
 p.add_argument('--confirm-reset',action='store_true',help='Autoriser la recréation des données des bases benchmark_a/c/d')
 a=p.parse_args()
 if not a.confirm_reset:p.error('Ajouter --confirm-reset : les bases benchmark_a/c/d seront réinitialisées.')
 if '/' in a.jmeter or '\\' in a.jmeter:a.jmeter=str(Path(a.jmeter).resolve())
 out=(ROOT/a.output).resolve();out.mkdir(parents=True,exist_ok=True)
 # Une exécution par répertoire : éviter d'ajouter aux JTL d'un run historique.
 if any(out.glob('*/meta.json')):raise SystemExit('Répertoire contient déjà des mesures : choisir un autre --output.')
 (out/'environment.json').write_text(json.dumps(environment(a),ensure_ascii=False,indent=2))
 for v in a.variants:
  jar=ROOT/f'variant-{v.lower()}/target/variant-{v.lower()}-1.0.0.jar'
  if not jar.exists():raise SystemExit(f'Construire le projet Maven avant: {jar}')
  for scenario,plan,levels,plateau in SCENARIOS:
   if a.scenario and scenario!=a.scenario:continue
   for threads in ([2] if a.smoke else levels):
    ramp=1 if a.smoke else 60; duration=7 if a.smoke else ramp+plateau
    folder=out/f'{v}-{plan}-{threads}';folder.mkdir()
    reset(v,a)
    env={**os.environ,'DB_URL':a.jdbc_prefix+'benchmark_'+v.lower(),'DB_USER':a.db_user,'DB_PASSWORD':a.db_password}
    with (folder/'app.log').open('w') as app_log:
     app=subprocess.Popen(['java','-Xms512m','-Xmx512m','-XX:+UseG1GC','-Duser.timezone=UTC','-jar',str(jar)],env=env,stdout=app_log,stderr=subprocess.STDOUT)
     try:
      wait_health(PORT[v],app)
      stop=threading.Event()
      def monitor():
       with (folder/'jvm.csv').open('w',newline='') as log:
        w=csv.writer(log);w.writerow(['timestamp_ms','cpu_fraction','heap_bytes','gc_seconds_total','threads','hikari_active','hikari_max'])
        while not stop.is_set():
         try:w.writerow(scrape(PORT[v],folder));log.flush()
         except Exception as e:
          with (folder/'monitor-errors.log').open('a') as err:err.write(str(e)+'\n')
         stop.wait(1 if a.smoke else 5)
      watcher=threading.Thread(target=monitor,daemon=True);watcher.start()
      start=time.time()
      print(f'Exécution {v} {scenario} {threads} threads (ramp={ramp}s, durée={duration}s)',flush=True)
      try:
       with (folder/'jmeter-console.log').open('w') as jl:
        result=subprocess.run(command(a,plan,v,threads,ramp,duration,folder),cwd=ROOT,stdout=jl,stderr=subprocess.STDOUT)
      finally:stop.set();watcher.join(6)
      finish=time.time()
      meta={'variant':v,'scenario':scenario,'threads':threads,'ramp_s':ramp,'duration_s':duration,'smoke':a.smoke,'wall_start_ms':int(start*1000),'wall_end_ms':int(finish*1000),'jmeter_exit':result.returncode,'jvm':'-Xms512m -Xmx512m -XX:+UseG1GC','database':a.jdbc_prefix+'benchmark_'+v.lower(),'influx_enabled':bool(os.environ.get('INFLUX_TOKEN'))}
      (folder/'meta.json').write_text(json.dumps(meta,indent=2))
      if result.returncode or not (folder/'samples.jtl').exists():raise RuntimeError(f'JMeter en échec: {folder}')
      with (folder/'samples.jtl').open(newline='') as sf:
       rows=list(csv.DictReader(sf))
      if not rows:raise RuntimeError(f'Aucun échantillon: {folder}')
      errors=sum(x.get('success','').lower()!='true' for x in rows)
      print(f'{len(rows)} échantillons, {errors} erreurs (ramp incluse)',flush=True)
     finally:
      app.terminate()
      try:app.wait(15)
      except subprocess.TimeoutExpired:app.kill();app.wait()
if __name__=='__main__':main()
