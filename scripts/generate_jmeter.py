#!/usr/bin/env python3
"""Génère les 4 plans JMeter 5.6.3 et les CSV reproductibles."""
from pathlib import Path
import csv, xml.etree.ElementTree as E, random
root=Path(__file__).resolve().parents[1]/'jmeter'; data=root/'data';data.mkdir(parents=True,exist_ok=True)
# Mélange déterministe des 100 000 IDs, avec catégorie correcte.
ids=list(range(1,100001));random.Random(42).shuffle(ids)
with (data/'ids.csv').open('w',newline='') as f:
 w=csv.writer(f);w.writerow(['categoryId','itemId','seedCode','seedSku'])
 for i in ids:
  c=(i-1)//50+1;w.writerow([c,i,f'CAT-{c:04d}',f'SKU-{i:06d}'])
with (data/'payloads.csv').open('w',newline='') as f:
 w=csv.writer(f);w.writerow(['payloadName','lightText','heavyText','categoryText'])
 for i in range(1,33):w.writerow([f'Produit-{i}',(f'light-{i:02d}-' * 150)[:900],(f'heavy-{i:02d}-' * 700)[:4900],(f'category-{i:02d}-' * 90)[:730]])

groovy=r'''
import groovy.json.JsonOutput
def mode = props.get('scenario') ?: vars.get('scenario')
def sequences = [
 'READ-heavy': ['GET items list','GET items list','GET items category','GET category items','GET items list','GET items list','GET items category','GET category items','GET items list','GET categories'],
 'JOIN-filter':['GET items category','GET items category','GET item id','GET items category','GET items category','GET item id','GET items category','GET items category','GET item id','GET items category'],
 'MIXED':['GET items list','POST items','GET items list','PUT items','GET items list','DELETE items','POST items','POST categories','GET items list','PUT categories'],
 'HEAVY-body':['POST items','PUT items']
]
def sequence=sequences[mode]
if(sequence==null) throw new IllegalArgumentException("Scénario inconnu "+mode)
// Chaque thread parcourt un cycle pondéré. Décalage sûr pour les lectures seulement.
int n=(vars.get('seq') ?: '0') as int
int offset=(mode in ['READ-heavy','JOIN-filter'])? (ctx.getThreadNum()%sequence.size()):0
String op=sequence[(n+offset)%sequence.size()]
vars.put('seq',String.valueOf(n+1))
vars.put('operation',op)
String cid=vars.get('categoryId'), iid=vars.get('itemId')
String host=props.get('host') ?: '127.0.0.1'
String port=props.get('port') ?: '8081'
String proto=props.get('protocol') ?: 'http'
String base=proto+'://'+host+':'+port
String description=mode=='HEAVY-body'?vars.get('heavyText'):vars.get('lightText')
String suffix=UUID.randomUUID().toString().replace('-','')
int page=0
if(op=='GET items list')page=(iid as int)%2000
def method=op.split(' ')[0]
def path=''
def body=null
switch(op){
 case 'GET items list': path='/items?page='+page+'&size=50&sort=id,asc';break
 case 'GET items category':path='/items?categoryId='+cid+'&page=0&size=50&sort=id,asc';break
 case 'GET category items':path='/categories/'+cid+'/items?page=0&size=50&sort=id,asc';break
 case 'GET categories':path='/categories?page='+((cid as int)%40)+'&size=50&sort=id,asc';break
 case 'GET item id':path='/items/'+iid;break
 case 'POST items':
    path='/items'
    body=[sku:'BENCH-'+suffix,name:vars.get('payloadName'),price:149.90,stock:50,category:base+'/categories/'+cid,description:description]
    break
 case 'PUT items':
    path='/items/'+iid
    body=[sku:vars.get('seedSku'),name:vars.get('payloadName'),price:249.90,stock:60,category:base+'/categories/'+cid,description:description]
    break
 case 'DELETE items':
    // Suppression du produit créé par le même thread. Pas de collision sur les ID de lecture.
    path='/items/'+(vars.get('createdItemId') ?: '-1')
    vars.remove('createdItemId');break
 case 'POST categories':
    path='/categories';body=[code:'B-'+suffix.substring(0,28),name:vars.get('payloadName'),description:vars.get('categoryText')];break
 case 'PUT categories':
    path='/categories/'+cid;body=[code:vars.get('seedCode'),name:vars.get('payloadName'),description:vars.get('categoryText')];break
}
sampler.setMethod(method)
sampler.getArguments().removeAllArguments()
sampler.setPostBodyRaw(body!=null)
sampler.setPath(path)
if(body!=null)sampler.addNonEncodedArgument('',JsonOutput.toJson(body),'')
'''
post=r'''
import groovy.json.JsonSlurper
String op=vars.get('operation')
prev.setSampleLabel(op)
int code=(prev.getResponseCode().isInteger()?prev.getResponseCode().toInteger():0)
def expected= op.startsWith('GET')?[200]:(op.startsWith('POST')?[201]:(op.startsWith('PUT')?[200,204]:[200,204]))
if(!(code in expected))prev.setSuccessful(false)
if(op=='POST items' && code==201 && (props.get('scenario') ?: vars.get('scenario'))=='MIXED'){
 try{
  def result=new JsonSlurper().parseText(prev.getResponseDataAsString())
  if(result.id==null)throw new IllegalStateException('ID absent du corps')
  vars.put('createdItemId',result.id.toString())
 }catch(Exception e){prev.setSuccessful(false);prev.setResponseMessage('ID POST absent: '+e.message)}
}
'''
def sub(parent,key,val,kind='stringProp'):
 p=E.SubElement(parent,kind,{'name':key});p.text=str(val);return p
def element(tag,name,gui,enabled=True):
 return E.Element(tag,{'guiclass':gui,'testclass':tag,'testname':name,'enabled':str(enabled).lower()})
def pair(ht,node):
 ht.append(node);return E.SubElement(ht,'hashTree')
def args(parent,name,values):
 ep=E.SubElement(parent,'elementProp',{'name':name,'elementType':'Arguments'})
 a=E.SubElement(ep,'collectionProp',{'name':'Arguments.arguments'})
 for k,v in values.items():
  e=E.SubElement(a,'elementProp',{'name':k,'elementType':'Argument'});sub(e,'Argument.name',k);sub(e,'Argument.value',v);sub(e,'Argument.metadata','=')
 return ep
def js(tag,name,script):
 e=element(tag,name,'TestBeanGUI')
 sub(e,'scriptLanguage','groovy');sub(e,'parameters','');sub(e,'filename','');sub(e,'cacheKey','true');sub(e,'script',script)
 return e
for mode,threads,dur,filename in [('READ-heavy',50,660,'read-heavy'),('JOIN-filter',60,540,'join-filter'),('MIXED',50,660,'mixed'),('HEAVY-body',30,540,'heavy-body')]:
 j=E.Element('jmeterTestPlan',{'version':'1.2','properties':'5.0','jmeter':'5.6.3'})
 chain=E.SubElement(j,'hashTree');plan=element('TestPlan',mode,'TestPlanGui')
 sub(plan,'TestPlan.comments','Plans paramétrables : -Jthreads, -Jramp, -Jduration, -Jport, -Jdata_dir');sub(plan,'TestPlan.functional_mode','false','boolProp');sub(plan,'TestPlan.tearDown_on_shutdown','true','boolProp');sub(plan,'TestPlan.serialize_threadgroups','false','boolProp')
 args(plan,'TestPlan.user_defined_variables',{'scenario':mode})
 tree=pair(chain,plan)
 tg=element('ThreadGroup',mode+' - palier','ThreadGroupGui')
 sub(tg,'ThreadGroup.on_sample_error','continue')
 loop=E.SubElement(tg,'elementProp',{'name':'ThreadGroup.main_controller','elementType':'LoopController','guiclass':'LoopControlPanel','testclass':'LoopController','testname':'Loop Controller','enabled':'true'})
 sub(loop,'LoopController.continue_forever','false','boolProp');sub(loop,'LoopController.loops','-1')
 sub(tg,'ThreadGroup.num_threads','${__P(threads,'+str(threads)+')}');sub(tg,'ThreadGroup.ramp_time','${__P(ramp,60)}');sub(tg,'ThreadGroup.scheduler','true','boolProp');sub(tg,'ThreadGroup.duration','${__P(duration,'+str(dur)+')}');sub(tg,'ThreadGroup.delay','0');sub(tg,'ThreadGroup.same_user_on_next_iteration','true','boolProp')
 t=pair(tree,tg)
 cfg=element('ConfigTestElement','HTTP Request Defaults','HttpDefaultsGui')
 args(cfg,'HTTPsampler.Arguments',{})
 for n,v in {'HTTPSampler.domain':'${__P(host,127.0.0.1)}','HTTPSampler.port':'${__P(port,8081)}','HTTPSampler.protocol':'${__P(protocol,http)}','HTTPSampler.connect_timeout':'10000','HTTPSampler.response_timeout':'30000','HTTPSampler.implementation':'HttpClient4'}.items():sub(cfg,n,v)
 pair(t,cfg)
 h=element('HeaderManager','JSON headers','HeaderPanel')
 coll=E.SubElement(h,'collectionProp',{'name':'HeaderManager.headers'})
 for name,value in [('Accept','application/json'),('Content-Type','application/json')]:
  he=E.SubElement(coll,'elementProp',{'name':'','elementType':'Header'});sub(he,'Header.name',name);sub(he,'Header.value',value)
 pair(t,h)
 for name,fn,columns in [('IDs existants','ids.csv','categoryId,itemId,seedCode,seedSku'),('Payloads','payloads.csv','payloadName,lightText,heavyText,categoryText')]:
  c=element('CSVDataSet',name,'TestBeanGUI')
  for k,v in {'filename':'${__P(data_dir,data)}/'+fn,'fileEncoding':'UTF-8','variableNames':columns,'delimiter':',','shareMode':'shareMode.all'}.items():sub(c,k,v)
  for k,v in {'ignoreFirstLine':'true','quotedData':'true','recycle':'true','stopThread':'false'}.items():sub(c,k,v,'boolProp')
  pair(t,c)
 s=element('HTTPSamplerProxy','Requête REST dynamique','HttpTestSampleGui')
 args(s,'HTTPsampler.Arguments',{})
 for k,v in {'HTTPSampler.domain':'','HTTPSampler.port':'','HTTPSampler.protocol':'','HTTPSampler.path':'/items','HTTPSampler.method':'GET','HTTPSampler.contentEncoding':'UTF-8'}.items():sub(s,k,v)
 sub(s,'HTTPSampler.follow_redirects','false','boolProp');sub(s,'HTTPSampler.auto_redirects','false','boolProp');sub(s,'HTTPSampler.use_keepalive','true','boolProp');sub(s,'HTTPSampler.postBodyRaw','false','boolProp')
 st=pair(t,s);pair(st,js('JSR223PreProcessor','Mix et contenu des requêtes',groovy));pair(st,js('JSR223PostProcessor','Statut HTTP, ID et libellé',post))
 backend=element('BackendListener','InfluxDB v2 (activer pour les runs monitorés)','BackendListenerGui',False)
 args(backend,'arguments',{'influxdbMetricsSender':'org.apache.jmeter.visualizers.backend.influxdb.HttpMetricsSender','influxdbUrl':'${__P(influx_url,http://localhost:8086/api/v2/write?org=perf&bucket=jmeter)}','influxdbToken':'${__P(influx_token,)}','application':'${__P(variant,A)}','measurement':'jmeter','summaryOnly':'false','samplersRegex':'.*','testTitle':mode+'-${__P(variant,A)}-${__P(threads,50)}','eventTags':'benchmark','percentiles':'50;95;99','TAG_variant':'${__P(variant,A)}','TAG_scenario':mode})
 sub(backend,'classname','org.apache.jmeter.visualizers.backend.influxdb.InfluxdbBackendListenerClient');sub(backend,'queueSize','5000')
 pair(tree,backend)
 E.indent(j,space='  ');E.ElementTree(j).write(root/(filename+'.jmx'),encoding='UTF-8',xml_declaration=True)
print('4 plans JMX + CSV')
