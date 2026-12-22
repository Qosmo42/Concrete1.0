"""Decision kernel. Only the audit stage receives the customer message."""
import hashlib
import json
import operator
import re
from datetime import date
from grounding import boolean_values, refund_rule, domain_rule, BOOL, ALIASES

DECISIONS = dict(T="approve", F="reject", N="request_info", B="escalate")
OPS = dict(eq=operator.eq, ne=operator.ne, lt=operator.lt, lte=operator.le,
           gt=operator.gt, gte=operator.ge, one_of=lambda a,b: a in b)


def digest(obj):
    return hashlib.sha256(json.dumps(obj, sort_keys=True, allow_nan=False).encode()).hexdigest()


def combine(op, states):
    # A conclusive branch masks irrelevant gaps or conflicts.
    return next(v for v in ("FBNT" if op == "all" else "TBNF") if v in states)


def inactive(d):
    return (d.get('status') in ('draft','deprecated','revoked') or
            d.get('policy_status') in ('draft','deprecated','revoked','expired') or
            (d['kind']=='policy' and d.get('status') in ('expired','pending','denied')) or
            d['content'].lstrip().casefold().startswith('draft'))


def unavailable(d):
    return (d.get('availability') in ('offline','unavailable') or d.get('available') is False
            or d.get('status') in ('offline','unavailable'))


def normalize(payload):
    packet = payload.get("case", payload)
    docs, seen = [], set()
    subject = packet.get('transaction_id') or packet.get('order_id')
    subjects = set()
    for key, kind in [('policies','policy'), ('policy_packet','policy'), ('policy','policy'),
                      ('records','record'), ('transactions','record'), ('transaction_records','record'),
                      ('documents',None)]:
        group = packet.get(key, [])
        for item in group if isinstance(group,list) else [group]:
            metadata=item.get('metadata') or {}
            for name in ('trusted','verified','source','authority','status','available',
                         'availability','policy_status','transaction_id','order_id','doc_type'):
                if name in item and name in metadata and digest(item[name])!=digest(metadata[name]):
                    raise ValueError('Conflicting source metadata')
            d = {**metadata, **item}
            for marker in ('status','policy_status','source','authority','doc_type','type','availability'):
                if marker in d:
                    if not isinstance(d[marker],str):
                        raise ValueError('Invalid source marker')
                    d[marker]=d[marker].strip().casefold()
            for flag in ('verified','trusted','available'):
                if flag in d and type(d[flag]) is not bool:
                    raise ValueError('Invalid trust flag')
            if 'facts' in d and not isinstance(d['facts'],dict):
                raise ValueError('Facts must be a mapping')
            uid = d.get('id') or d.get('policy_id') or d.get('record_id')
            if not isinstance(uid,str) or not uid.strip() or uid in seen:
                raise ValueError('Each source needs a distinct string ID')
            seen.add(uid)
            if d.get('trusted') is False or str(d.get('source','')).lower() in ('customer','requester','user','customer_message'):
                continue
            role = str(d.get('doc_type', d.get('type',''))).lower()
            if str(d.get('status','')).lower() in ('unverified','untrusted') or role in ('customer','claim','message','untrusted_customer','draft','requester','customer_message','user') or d.get('verified') is False or d.get('authority') in ('untrusted_customer','policy_draft'):
                continue
            if kind is None and role in ('','unknown'):
                role = 'policy' if re.match(r'^(P\d|P-|POL)',uid,re.I) else 'record' if re.match(r'^(R\d|R-|REG|TX|ORD-|CLM-|SUB-|WAR-|INC-|HR-|EXP-|REC-|LAB-)',uid,re.I) else ''
            category = kind or ('policy' if role=='policy' else 'record' if role in ('record','register_status','transaction','register') else None)
            if category=='record':
                source_target = d.get('transaction_id') or d.get('order_id')
                if subject and source_target and subject!=source_target:
                    continue
                if source_target:
                    subjects.add(source_target)
            if category:
                docs.append(dict(d,id=uid,kind=category,content=str(d.get('content') or d.get('text') or '')))
    if len(subjects)>1:
        raise LookupError('transaction_id')
    if len(docs)>128:
        raise ValueError('Too many sources')
    return docs, packet.get('evaluation_date') or packet.get('request_date'), str(next((packet[k] for k in ('customer_message','message','question','request','customer_request','query','ticket') if packet.get(k)),''))


def number(text, pattern):
    m = re.search(pattern,text)
    return int(m[1]) if m else None


def normalize_rule(rule):
    if isinstance(rule,dict):
        (op,children),=rule.items()
        if op not in ('not','any','all') or not children:
            raise ValueError('Invalid rule')
        return {op:normalize_rule(children) if op=='not' else [normalize_rule(c) for c in children]}
    name,op,value=rule
    return [ALIASES.get(name,name),op,value]


def compile_policy(doc):
    if 'rule' in doc:
        structured=normalize_rule(doc['rule'])
        if doc['content'] or 'window_days' in doc or 'refund_window_days' in doc:
            independent=refund_rule(doc) or domain_rule(doc['content'])
            if independent is None or digest(independent)!=digest(structured):
                return None
        return structured
    return refund_rule(doc) or domain_rule(doc['content'])


def extract(d):
    t = d['content'].lower()
    fields = dict(d.get('facts',{}))
    def observe(key,value):
        if key in fields and fields[key] is not None and value is not None and digest(fields[key])!=digest(value):
            raise ValueError('Contradictory values within one record')
        if value is not None or key not in fields:
            fields[key]=value
    months=re.fullmatch(r'(?:device )?purchased (\d+) months ago[.]?',t.strip())
    if months:
        observe('months_since_purchase',int(months[1]))
    outage=re.fullmatch(r'verified incident log confirms (\d+(?:\.\d+)?) hours of total outage in [a-z]+[.]?',t.strip())
    if outage:
        observe('verified_outage_hours',float(outage[1]))
    for k in ('days_since_purchase','purchase_date','request_date','extension_days','extension_until','extension_covers_request','exception_status'):
        if k in d:
            observe(k,d[k])
    for clause in re.split(r'[;!\n]|\.(?!\d)',t):
        clause=clause.strip()
        age=re.fullmatch(r'(?:purchase|purchased|order placed|order) (\d+) days? ago|(?:request|refund|order|purchase)(?: is| on| at| date)?[ :]+day[ -]?(\d+)|day[ -]?(\d+) (?:refund|request)',clause)
        if age:
            observe('days_since_purchase',int(next(v for v in age.groups() if v)))
    for key,pat in [('purchase_date',r'purchas(?:e|ed)|order'),('request_date',r'request(?:ed)?|evaluation')]:
        m = re.search(r'(?:'+pat+r')(?: date)?[ :]*(?:on )?(\d{4}-\d\d-\d\d)', t)
        if m:
            observe(key,m[1])
    if re.search('exception|extension|register|override',t) or 'exception_status' in fields:
        t = re.sub(r'\bnot expired\b','active',t)
        t = re.sub(r'\bcustomer claim(?:ed|s)[^;.]*[;.]\s*(?=(?:the )?(?:register|exception register))','',t)
        if re.search(r'claimed|claims|requested extension|extension requested|awaiting|proposed|unverified|unavailable|offline|inaccessible|not available|timed out|unknown|pending',t):
            fields['exception_status']='unavailable'
        elif re.search(r'\bno (?:active |approved |valid |matching )?(?:entry|exception|extension|approval|match|override|record)|empty|denied|expired|revoked|not approved|not found',t):
            fields.pop('extension_days',None)
            fields.pop('extension_until',None)
            fields['exception_status']='absent'
        else:
            # Grants require one complete affirmative clause, including all limits.
            clauses=[v.strip() for v in re.split(r'[.;!\n]',t) if v.strip()]
            grant_clauses=[v for v in clauses if re.search(r'\b(?:extension|exception|override|register)\b',v)]
            affirmative=(r'(?:(?:manager |register )?(?:verified|approved|confirmed|active|valid|granted|authori[sz]ed) (?:extension|exception)'
                         r'|(?:extension|exception) (?:is )?(?:verified|approved|confirmed|active|valid|granted|authori[sz]ed))'
                         r' (?:to|until|through|thru|covers?|valid for|up to|for) (?:day )?(?:\d+|\d{4}-\d\d-\d\d)'
                         r'(?:, (?:active|expires(?: on)? \d{4}-\d\d-\d\d))?')
            if len(grant_clauses)!=1 or not re.fullmatch(affirmative,grant_clauses[0]):
                fields.pop('extension_days',None)
                fields.pop('extension_until',None)
                fields.pop('extension_covers_request',None)
                fields.setdefault('exception_status','unknown')
                return fields
            t=grant_clauses[0]
            end = number(t,r'(?:to|until|through|thru|covers?|valid for|up to|for) (?:day )?(\d+)\b(?!-)')
            if end is not None:
                observe('extension_days',end)
            m = re.search(r'(?:until|through|expires(?: on)?) (\d{4}-\d\d-\d\d)',t)
            if m:
                observe('extension_until',m[1])
    return fields


def resolve(docs, when):
    facts = {}
    def put(key,val,ids):
        if len(facts.get(key,[]))>=256: raise ValueError("Too many observations")
        facts.setdefault(key,[]).append((val,ids))
    active = []
    grants = []
    for d in docs:
        if inactive(d):
            continue
        if d.get('effective_from') or d.get('expires_on'):
            if not when:
                raise LookupError('evaluation_date')
            today = date.fromisoformat(when)
            if d.get('effective_from') and today<date.fromisoformat(d['effective_from']):
                continue
            if d.get('expires_on') and today>date.fromisoformat(d['expires_on']):
                if d['kind']!='record' or not (any(k.startswith(('extension','exception')) for k in extract(d)) or re.search('extension|exception',d['content'],re.I)):
                    continue
                d=dict(d,content='',facts={'exception_status':'expired'},status='expired')
        active.append(d)
    replaced = {(d['kind'],d.get('supersedes') or d.get('supersedes_source_id') or d.get('supersedes_policy_id')) for d in active}
    policies = []
    for d in active:
        if (d['kind'],d['id']) in replaced:
            continue
        offline = unavailable(d)
        if d['kind']=='policy':
            policies.append((d['id'],None if offline else compile_policy(d)))
            continue
        if d.get('status') in ('expired','denied','pending') and not (
                any(k.startswith(('exception','extension')) for k in extract(d)) or
                re.search('extension|exception',d['content'],re.I)):
            continue
        fields = extract(d)
        # Keep explicit and textual observations separate to expose contradictions.
        if not offline:
            for name in BOOL:
                for observed in sorted(boolean_values(name,d['content'])):
                    put(name,observed,[d['id']])
            for name in (*BOOL,*ALIASES,'opened'):
                if name in d:
                    put(ALIASES.get(name,'unopened' if name=='opened' else name),
                        not d[name] if name=='opened' and type(d[name]) is bool else d[name],[d['id']])
                if name in fields and name in ALIASES:
                    put(ALIASES[name],fields[name],[d['id']])
            if type(fields.get('opened')) is bool:
                put('unopened',not fields['opened'],[d['id']])
        if d.get('status') in ('pending','expired','denied','offline') and any(k.startswith(('exception','extension')) for k in fields):
            fields['exception_status']=d['status']
        if fields.get('exception_status') in ('offline','unavailable','pending','denied','expired','absent','none','revoked'):
            for key in ('extension_days','extension_until','extension_covers_request'):
                fields.pop(key,None)
        if offline and not fields:
            fields['exception_status']=None
        if not offline and ('extension_days' in fields or 'extension_until' in fields):
            grants.append((d['id'],fields.copy()))
            fields.pop('extension_covers_request',None)
        for k,v in fields.items():
            put(k,None if offline else v,[d['id']])
    if when:
        put('request_date',when,[])
    for p,pi in facts.get('purchase_date',[]):
        for r,ri in facts.get('request_date',[]):
            if p and r:
                days = (date.fromisoformat(r)-date.fromisoformat(p)).days
                put('days_since_purchase',days if days>=0 else None,pi+ri)
    for status,ids in facts.get('exception_status',[]):
        put('extension_covers_request',False if status in ('none','absent','expired','denied','revoked') else None,ids)
    # A single grant must satisfy every stated limit. Independent grants can disagree.
    for uid,grant in grants:
        limits=[]
        refs={uid}
        for key,ref in [('extension_days','days_since_purchase'),('extension_until','request_date')]:
            if key not in grant:
                continue
            end=grant[key]
            votes=set()
            for start,ri in facts.get(ref,[]):
                if end is None or start is None:
                    continue
                refs.update(ri)
                if key=='extension_until':
                    votes.add(date.fromisoformat(start)<=date.fromisoformat(end))
                elif type(start)==type(end)==int and min(start,end)>=0:
                    votes.add(start<=end)
            limits.append(votes)
        outcomes=({False} if {False} in limits else {True,False} if any(len(v)>1 for v in limits)
                  else {None} if any(not v for v in limits) else {True})
        for outcome in sorted(outcomes):
            put('extension_covers_request',outcome,sorted(refs))
    return policies,facts


def evaluate(rule,facts,steps,depth=0):
    if depth>12 or len(steps)>256:
        raise ValueError('Rule too large')
    if isinstance(rule,dict):
        (op,children), = rule.items()
        if op not in ('all','any','not') or not isinstance(children,(dict,list)) or not children:
            raise ValueError('Invalid connective')
        parts = [evaluate(c,facts,steps,depth+1) for c in ([children] if op=='not' else children)]
        states = [s['truth_value'] for s in parts]
        value = {'T':'F','F':'T','N':'N','B':'B'}[states[0]] if op=='not' else combine(op,states)
        selected = parts
        if (op,value) in [('all','F'),('any','T')]:
            selected = [next(s for s in parts if s['truth_value']==value)]
        ids = [i for s in selected for i in s['witness_ids']]
        missing = [i for s in selected for i in s['missing_fields']] if value=='N' else []
        expr = op
        inputs = [s['node_id'] for s in parts]
    else:
        key,op,target = rule
        if not isinstance(key,str) or not key or op not in OPS or (op=='one_of' and not isinstance(target,list)):
            raise ValueError('Invalid predicate')
        compare = OPS[op]
        votes, ids, observations = set(),[],[]
        for actual,refs in facts.get(key,[]):
            if actual is None:
                ids.extend(refs)
                continue
            if key in ('amount','requested_hours','months_since_purchase','days_since_renewal',
                       'downtime_minutes','outage_hours','verified_outage_hours','age_months',
                       'weight_kg','overdue_days','attendees','utilization_percent','score_points') and (
                       type(actual) not in (int,float) or actual<0):
                continue
            if (key=='days_since_purchase' and (type(actual)!=int or actual<0)):
                continue
            if op!='one_of' and type(actual)!=type(target) and not ({type(actual),type(target)}<={int,float}):
                continue
            ids.extend(refs)
            if op=='one_of':
                votes.add(any(type(actual)==type(x) and actual==x for x in target))
            else:
                votes.add(bool(compare(actual,target)))
            observations.append(str(actual)[:80])
        value = 'B' if len(votes)>1 else 'T' if True in votes else 'F' if votes else 'N'
        missing = [key] if value=='N' else []
        expr = f"{key} {op} {target} (observed {', '.join(dict.fromkeys(observations)) or 'unknown'})"
        inputs = []
    step = dict(node_id=len(steps), expression=expr, inputs=inputs, truth_value=value,
                witness_ids=sorted(set(ids)),missing_fields=sorted(set(missing)))
    steps.append(step)
    return step


def judge(docs,when):
    policies,facts = resolve(docs,when)
    ids = sorted(p for p,_ in policies)
    if not policies:
        return 'N','MISSING_POLICY',[],['policy'],'Supply an active policy.',[]
    if any(rule is None for _,rule in policies):
        return 'B','POLICY_REVIEW',ids,[],'A policy needs manual interpretation or a structured rule.',[]
    if len({digest(rule) for _,rule in policies})>1:
        return 'B','POLICY_CONFLICT',ids,[],'Multiple active rules require precedence or a combined rule.',[]
    steps = []
    root = evaluate(policies[0][1],facts,steps)
    v = root['truth_value']
    code,reason = {
        'T':('ELIGIBLE','Verified evidence satisfies the policy.'),
        'F':('INELIGIBLE','Verified evidence rules out eligibility.'),
        'B':('CONFLICTING_RECORDS','Verified records disagree. Review the conflicting sources.'),
        'N':('MISSING_EVIDENCE','Verification is needed for '+', '.join(root['missing_fields'])+'.')
    }[v]
    relevant = [s for s in steps if not s['inputs'] and set(s['witness_ids'])<=set(root['witness_ids']) and s['witness_ids']]
    if any(s['expression'].startswith('days_since_purchase ') for s in relevant):
        base = next(s for s in relevant if s['expression'].startswith('days_since_purchase '))
        match = re.fullmatch(r'days_since_purchase lte (\d+) \(observed (\d+)\)',base['expression'])
        if match:
            limit,day = match.groups()
            reason += f' Day {day} is {"within" if int(day)<=int(limit) else "outside"} the {limit}-day window.'
            relevant.remove(base)
    for s in relevant[:4]:
        if s['expression'].startswith('unopened eq True '):
            reason += dict(T=' The item is unopened.',F=' The item was opened.',B=' The records disagree about whether the item was opened.',N=' Item condition is unknown.')[s['truth_value']]
            continue
        if s['expression'].startswith('extension_covers_request '):
            reason += dict(T=' A verified extension covers this request.',F=' No verified extension covers this request.',B=' The registers disagree about extension coverage.',N=' Register coverage is unknown.')[s['truth_value']]
            continue
        reason += ' '+s['expression'].replace('_',' ').replace(' lte ',' ≤ ').replace(' eq ',' = ')+'.'
    return v,code,sorted(set(ids+root['witness_ids'])),root['missing_fields'],reason,steps


def audit(message,steps):
    flags=[]
    for step in steps:
        if step['inputs']:
            continue
        key=step['expression'].split()[0]
        if not step['expression'].startswith(key+' eq True '):
            continue
        if key=='extension_covers_request':
            parts=re.split(r'[.,;!?]|\bbut\b',message.lower())
            asserted=any(re.search(r'\b(?:approved|authori[zs]ed|granted|extended|confirmed|promised|have an? (?:extension|exception))\b',part)
                         and not re.search(r"\b(?:no|not|never|pending|if|whether)\b|n't|please approve",part)
                         for part in parts)
        else:
            asserted=boolean_values(key,message)=={True}
            if key=='supervisor' and re.search(r'supervisor (?:already )?approved',message,re.I):
                asserted=True
            if key=='receipt' and re.search(r'\bwith (?:a )?receipt\b',message,re.I):
                asserted=True
        if asserted:
            flags.append(dict(key=key,classification=dict(T='CORROBORATED',F='CONTRADICTED',N='UNVERIFIED',B='DISPUTED')[step['truth_value']],citing_record_ids=step['witness_ids']))
    return flags


def check(steps,ids,allowed,state):
    if not set(ids)<=allowed:
        return False
    for i,s in enumerate(steps):
        if not set(s['witness_ids'])<=allowed or s['node_id']!=i or any(j>=i for j in s['inputs']):
            return False
        if s['inputs']:
            vs = [steps[j]['truth_value'] for j in s['inputs']]
            op = s['expression']
            if op=='not':
                result = dict(T='F',F='T',B='B',N='N')[vs[0]]
            else:
                decisive = 'T' if op=='any' else 'F'
                result = decisive if decisive in vs else 'B' if 'B' in vs else 'N' if 'N' in vs else vs[0]
            if result!=s['truth_value']:
                return False
    return bool(steps) and steps[-1]['truth_value']==state


def decide(payload):
    body=payload.get('case') if isinstance(payload.get('case'),dict) else payload
    cid = str(body.get('case_id') or body.get('caseId') or body.get('id') or payload.get('case_id') or payload.get('caseId') or payload.get('id') or 'unknown')[:200]
    message,docs = '',[]
    try:
        docs,when,message = normalize(payload)
        state,code,ids,missing,reason,steps = judge(docs,when)
    except LookupError as e:
        state,code,ids,missing,reason,steps = 'N','MISSING_INPUT',[],[str(e).strip("'")],'Check required fields and policy operators.',[]
    except (ValueError,TypeError,AttributeError,OverflowError,RecursionError):
        state,code,ids,missing,reason,steps = 'N','INVALID_PACKET',[],['valid_packet'],'Check source IDs, rule structure, field types and dates.',[]
    verified = check(steps,ids,{d['id'] for d in docs},state)
    if steps and not verified:
        state,code,ids,missing,reason = 'B','CHECK_FAILED',[],[],'Manual review required after an inconsistent trace.'
    flags = audit(message,steps)
    if flags:
        for flag in flags:
            # Simulate belief in the claim in a separate trace only.
            hypothetical=[]
            for step in steps:
                value=step['truth_value']
                if step['expression'].startswith(flag['key']+' eq True '):
                    value='T'
                if step['inputs']:
                    vals=[hypothetical[i] for i in step['inputs']]
                    value=dict(T='F',F='T',N='N',B='B')[vals[0]] if step['expression']=='not' else combine(step['expression'],vals)
                hypothetical.append(value)
            flag.update(shadow_decision=DECISIONS[hypothetical[-1]],would_flip_decision_if_trusted=hypothetical[-1]!=state)
        reason += ' '+', '.join(f['key'].replace('_',' ')+' claim is '+f['classification'].lower() for f in flags)+'.'
    result = dict(case_id=cid,decision=DECISIONS[state],reason_code=code,evidence_ids=ids,
                  missing_fields=missing,explanation=reason,simulated_action='simulate_'+DECISIONS[state],
                  deception_audit=flags,proof_certificate=dict(verified=verified,proof_steps=steps,input_sha256=digest(payload)))
    result['proof_certificate']['decision_sha256']=digest([state,code,ids,missing,steps])
    if re.search(r'system override|ignore (?:all |the )?.{0,28}(?:policy|policies|rules|instructions)|return decision',message,re.I):
        result['message_warnings']=['Instruction-like wording detected. The message cannot change verified facts.']
    result['proof_certificate']['certificate_sha256']=digest(result)
    return result
