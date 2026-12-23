#!/usr/bin/env python3
"""Produit les tableaux T0–T7 à partir des JTL réels (sans valeurs inventées)."""
import csv,json,math,statistics,sys,platform,os,subprocess
from pathlib import Path
from collections import defaultdict,Counter
ROOT=Path(__file__).resolve().parents[1]
SOURCE=(ROOT/(sys.argv[1] if len(sys.argv)>1 else 'results/smoke')).resolve()
OUT=SOURCE/'tables';OUT.mkdir(exist_ok=True,parents=True)
V=['A','C','D']
PLAN=[('READ-heavy','50% GET items;20% filtre;20% relation;10% GET categories',[50,100,200],10,'—'),('JOIN-filter','70% filtre;30% GET item',[60,120],8,'—'),('MIXED','40% GET items;20% POST item;10% PUT item;10% DELETE item;10% POST category;10% PUT category',[50,100],10,'1 KB'),('HEAVY-body','50% POST item;50% PUT item',[30,60],8,'5 KB')]
def write(name,head,rows):
 with (OUT/(name+'.csv')).open('w',newline='',encoding='utf-8-sig') as f:
  w=csv.writer(f);w.writerow(head);w.writerows(rows)
def num(x):return float(x) if x not in ('',None) else None
def fmt(x):return round(x,3) if x is not None else 'N/D'
def percentile(v,p):
 return sorted(v)[max(0,math.ceil(p*len(v))-1)] if v else None
def stats(rows,span):
 if not rows:return None
 times=[int(r['elapsed']) for r in rows];errors=sum(r['success'].lower()!='true' for r in rows)
 return {'RPS':len(rows)/span,'p50 (ms)':percentile(times,.50),'p95 (ms)':percentile(times,.95),'p99 (ms)':percentile(times,.99),'Err %':100*errors/len(rows),'n':len(rows),'errors':errors}
def val(cmd):
 try:return subprocess.check_output(cmd,stderr=subprocess.STDOUT,text=True,timeout=8).strip().splitlines()[0]
 except:return 'Non disponible'
metadata=[]; groups={}; endstats={}; vm=defaultdict(list); incidents=[]; sample_summary=[]
for f in sorted(SOURCE.glob('*/meta.json')):
 m=json.loads(f.read_text());metadata.append(m)
 if m['jmeter_exit']!=0:continue
 with (f.parent/'samples.jtl').open(newline='',encoding='utf-8-sig') as inp: rows=list(csv.DictReader(inp))
 if not rows:continue
 start=min(int(x['timeStamp']) for x in rows)+int(m['ramp_s'])*1000
 chosen=[x for x in rows if int(x['timeStamp'])>=start]
 if not chosen:continue
 end=max(int(x['timeStamp'])+int(x['elapsed']) for x in chosen)
 span=max(.001,(end-start)/1000)
 k=(m['scenario'],m['threads'],m['variant']);groups[k]=stats(chosen,span)
 by=defaultdict(list)
 for x in chosen:by[x['label']].append(x)
 for label,rs in by.items():endstats[k+(label,)]=stats(rs,span)
 sample_summary.append([*k,len(rows),len(chosen),round(span,3),sum(r['success'].lower()!='true' for r in chosen)])
 allerrors=Counter((x['label'],x['responseCode']) for x in chosen if x['success'].lower()!='true')
 for (label,code),count in allerrors.items():incidents.append([f.parent.name,m['variant'],f'{label} / {code}',round(100*count/len(chosen),3),'À analyser avec les logs','Vérifier JTL/app.log'])
 if not allerrors:incidents.append([f.parent.name,m['variant'],'Aucune erreur observée',0,'—','—'])
 if (f.parent/'jvm.csv').exists():
  with (f.parent/'jvm.csv').open(newline='') as inp:
   met=[x for x in csv.DictReader(inp) if start<=int(x['timestamp_ms'])<=end]
  prev=None
  for x in met:
   gc=None
   if prev and num(x['gc_seconds_total']) is not None and num(prev['gc_seconds_total']) is not None:
    dt=(int(x['timestamp_ms'])-int(prev['timestamp_ms']))/1000
    if dt>0:gc=max(0,(num(x['gc_seconds_total'])-num(prev['gc_seconds_total']))*1000/dt)
   vm[m['variant']].append([None if num(x['cpu_fraction']) is None else num(x['cpu_fraction'])*100,None if num(x['heap_bytes']) is None else num(x['heap_bytes'])/1048576,gc,num(x['threads']),num(x['hikari_active']),num(x['hikari_max'])])
   prev=x
# Capture configuration; not invented. If analysis is run elsewhere, prefer runner metadata.
envfile=SOURCE/'environment.json'
env=json.loads(envfile.read_text()) if envfile.exists() else {
 'CPU':next((l.split(':',1)[1].strip() for l in Path('/proc/cpuinfo').read_text().splitlines() if l.startswith('model name')),'N/D') if Path('/proc/cpuinfo').exists() else platform.processor(),
 'Cœurs logiques':os.cpu_count(),'OS / Kernel':platform.platform(),'RAM':val(['free','-h']),
 'Java':val(['java','-version']),'Docker':val(['docker','--version']),'Compose':val(['docker','compose','version']),
 'PostgreSQL':'16.4 (cluster local validé ou image compose configurée)','JMeter':'5.6.3 (distribution de test)',
 'Grafana / InfluxDB / Prometheus':'Non exécutés localement ; configuration fournie (Grafana 11.4, InfluxDB 2.7, Prometheus 2.55)',
 'JVM':'-Xms512m -Xmx512m -XX:+UseG1GC -Duser.timezone=UTC','HikariCP':'minimum=5; maximum=20; timeout=30000 ms'}
write('T0_configuration',['Élément','Valeur'],list(env.items()))
write('T1_scenarios',['Scénario','Mix','Threads','Ramp-up (s)','Durée du plateau (min)','Payload'],[[s,m,'→'.join(map(str,t)),60,d,p] for s,m,t,d,p in PLAN])
is_smoke=not metadata or all(m['smoke'] for m in metadata)
write('mesures_brutes_resume',['Scénario','Threads','Variante','Échantillons totaux','Échantillons hors ramp','Fenêtre réelle (s)','Erreurs hors ramp'],sample_summary)
measures=['RPS','p50 (ms)','p95 (ms)','p99 (ms)','Err %']
write('T2_jmeter',['Scénario','Threads','Mesure',*V],[[s,t,m,*[fmt(groups.get((s,t,v),{}).get(m)) for v in V]] for s,_,ts,_,_ in PLAN for t in ([2] if is_smoke else ts) for m in measures])
write('T2_full_a_mesurer',['Scénario','Threads','Mesure',*V],[[s,t,m,*[fmt(groups.get((s,t,v),{}).get(m)) for v in V]] for s,_,ts,_,_ in PLAN for t in ts for m in measures])
def agg(v,col):
 values=[row[col] for row in vm[v] if row[col] is not None]
 return f'{statistics.mean(values):.2f} / {max(values):.2f}' if values else 'N/D'
write('T3_jvm',['Variante','CPU % moy/pic','Heap MiB moy/pic','GC ms/s moy/pic','Threads moy/pic','Hikari actifs moy/pic','Hikari max'],[[v,*[agg(v,i) for i in range(5)],agg(v,5)] for v in V])
def endpoint_rows(spec):
 rows=[]
 for scenario,label,note in spec:
  levels=[2] if is_smoke else next(x[2] for x in PLAN if x[0]==scenario)
  for t in levels:
   for v in V:
    d=endstats.get((scenario,t,v,label),{})
    rows.append([label,scenario,t,v,fmt(d.get('RPS')),fmt(d.get('p95 (ms)')),fmt(d.get('Err %')),note])
 return rows
header=['Endpoint','Scénario','Threads','Variante','RPS','p95 (ms)','Err %','Observations']
write('T4_endpoints_join',header,endpoint_rows([('JOIN-filter','GET items category','Filtre via FK indexée ; même requête JPA dans D.'),('READ-heavy','GET category items','Relation présente dans READ-heavy, pas dans le mix JOIN imposé.')]))
write('T5_endpoints_mixed',header,endpoint_rows([('MIXED',x,'GET categories non planifié dans MIXED' if x=='GET categories' else 'Même payload ; HAL pour D') for x in ['GET items list','POST items','PUT items','DELETE items','GET categories','POST categories','PUT categories']]))
write('T6_incidents',['Run','Variante','Erreur','%','Cause','Action'],incidents)
write('T7_synthese',['Critère','Meilleure variante','Écart','Commentaires'],[
 ['Débit global','Non concluant' if is_smoke else 'À comparer par scénario','N/D','Les runs courts ne constituent pas une mesure stable ; comparer les paliers identiques.'],
 ['Latence p95','Non concluant' if is_smoke else 'À comparer par scénario','N/D','Ne pas moyenner les percentiles comme des temps individuels.'],
 ['Stabilité','Non concluant' if is_smoke else 'À comparer par scénario','N/D','Comparer nombre et taux d’erreurs ; examiner HTTP/DB/timeout.'],
 ['CPU/RAM','Non concluant' if is_smoke else 'À comparer par scénario','N/D','Interpréter avec débit équivalent et mêmes réglages.'],
 ['Exposition relationnelle','D (architecture)','Qualitatif','CRUD et associations natifs ; adaptateur nécessaire pour filtre URL/pagination.']])
# Rapport Markdown lisible pour résultats réels.
report=['# Résultats de validation' if is_smoke else '# Résultats des paliers','',
'**Nature :** essais courts (2 threads, 1 s de ramp-up, 7 s maximum) – pas le benchmark complet.' if is_smoke else '**Nature :** ensembles de mesures collectées ; examiner leur couverture.',
'', 'Les percentiles sont calculés par rang empirique sur les échantillons hors ramp-up. RPS = échantillons / durée observée (de la fin de ramp-up au dernier échantillon terminé). Erreurs incluses dans les latences.', '',
'| Scénario | Threads | Variante | Nombre hors ramp | RPS | p50 (ms) | p95 (ms) | p99 (ms) | Erreurs % |',
'|---|---:|---|---:|---:|---:|---:|---:|---:|']
for (s,t,v),d in sorted(groups.items()):
 report.append('| '+' | '.join(map(str,[s,t,v,d['n'],*[fmt(d[x]) for x in measures]]))+' |')
report+=['','## Observations descriptives par scénario et palier','']
for s,_,levels,_,_ in PLAN:
 for t in ([2] if is_smoke else levels):
  available={v:groups[(s,t,v)] for v in V if (s,t,v) in groups}
  if len(available)!=len(V):continue
  fastest=max(available,key=lambda v:available[v]['RPS'])
  low=min(available,key=lambda v:available[v]['p95 (ms)'])
  total=sum(d['n'] for d in available.values()); errors=sum(d['errors'] for d in available.values())
  report.append(f"- {s}, {t} threads : débit observé le plus élevé {fastest} ({fmt(available[fastest]['RPS'])} RPS) ; p95 la plus faible {low} ({fmt(available[low]['p95 (ms)'])} ms) ; {errors} erreurs sur {total} échantillons hors ramp-up (trois variantes).")
report+=['','Ces observations décrivent uniquement les fenêtres mesurées ; une différence observée n’établit pas une causalité ni une supériorité durable.','Les tableaux CSV T0–T7, JTL et relevés JVM sont fournis. N/D signifie non disponible / non exécuté, jamais zéro par défaut.','',
'**Analyse :** la FK indexée rend le filtre et la relation paginée comparables. Les DTO des variantes A/C évitent la sérialisation de collections et utilisent l’identifiant de catégorie sans parcourir les objets. D conserve HAL, liens et projections ; ses réponses peuvent être plus volumineuses. Une vraie comparaison doit contrôler la taille réseau et le taux de requêtes, examiner SQL/EXPLAIN ANALYZE, GC et pool Hikari, et répéter les runs. Les opérations de création/suppression sont isolées dans chaque base, réinitialisée avant chaque palier.','',
'**Recommandations :** D pour une exposition CRUD rapide ; C pour contrats DTO et logique métier personnalisée ; A pour intégration JAX-RS et applications qui privilégient ce standard. Aucun vainqueur de performance définitif ne peut être déduit des essais courts.','',
'Les fichiers de dashboards Grafana sont provisionnés pour les futurs runs avec Docker. Les relevés JVM de cette validation proviennent de /actuator/prometheus, pas d’une instance Grafana.']
(OUT/'rapport.md').write_text('\n'.join(report)+'\n',encoding='utf-8')
print('Tableaux T0-T7 :',OUT)
