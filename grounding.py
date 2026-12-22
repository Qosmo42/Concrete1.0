"""Controlled English templates. Unrecognized evidence never establishes a Boolean."""
import re

ITEM = r'(?:item|product|package|box)'
BOOL = {
    'water_damage': (r'(?:water damage (?:detected|present)|(?:diagnostics report: )?liquid damage indicator triggered)',r'no water damage(?: detected)?'),
    'unopened': (
        rf'(?:(?:the )?{ITEM} (?:is |was |remains )?)?(?:unopened|still sealed|sealed|not opened)',
        rf'(?:(?:the )?{ITEM} (?:is |was |has been )?)?(?:opened|open|unsealed|not unopened|seal broken|seal broken and item opened)'),
    'receipt': (
        r'(?:a |the )?receipt (?:is |was )?(?:attached|provided|present|submitted|on file|verified)',
        r'(?:no receipt(?: (?:is |was )?(?:attached|provided|present|submitted|on file))?|(?:the )?receipt (?:is |was )?(?:missing|absent|not (?:attached|provided|present|submitted|on file)))'),
    'subscription_active': (r'subscription (?:is )?active',r'subscription (?:is )?(?:inactive|expired|not active)'),
    'warranty_valid': (r'warranty (?:is )?valid',r'warranty (?:is )?(?:expired|invalid|not valid)'),
    'mfa_enabled': (r'mfa (?:is )?enabled',r'mfa (?:is )?(?:disabled|not enabled)'),
    'outage_verified': (r'outage (?:is |was )?verified',r'outage (?:is |was )?(?:unverified|not verified)'),
}
ALIASES = {'receipt_attached':'receipt','has_receipt':'receipt','receipt_present':'receipt',
           'item_unopened':'unopened','product_unopened':'unopened','is_unopened':'unopened'}
TOPICS = dict(water_damage=r'(?:water|liquid) damage',unopened=r'unopened|opened|sealed|unsealed|seal broken|open',
              receipt=r'receipts?',subscription_active=r'subscription',
              warranty_valid=r'warranty',mfa_enabled=r'mfa',outage_verified=r'outage')


def clean(text):
    return ' '.join(text.casefold().split()).strip(' .')


def boolean_values(key, text):
    """Inspect full clauses. Do not accept positive substrings inside negative claims."""
    key = ALIASES.get(key,key)
    if key not in BOOL:
        return set()
    found = set()
    for phrase in re.split(r'[.;!\n]+',text):
        phrase = clean(phrase)
        if not phrase or not re.search(r'\b(?:'+TOPICS[key]+r')\b',phrase):
            continue
        for value, pattern in zip((True,False),BOOL[key]):
            if re.fullmatch(pattern,phrase):
                found.add(value)
                break
        else:
            return set()
    return found


def verify_boolean(key, value, quote, source):
    if boolean_values(key,source)!={value} or boolean_values(key,quote)!={value}:
        raise ValueError('Boolean is not supported by an unambiguous source clause')


def refund_rule(doc):
    text=clean(doc['content'])
    limit=doc.get('window_days',doc.get('refund_window_days'))
    allow=doc.get('allow_exception',False)
    unopened=False
    if type(allow) is not bool:
        return None
    if text:
        # Strip only known clauses. A full match below prevents dropping other conditions.
        conditions=[
            r'(?:for )?unopened (?:items|products|packages)(?: only)?',
            r'only for unopened (?:items|products|packages)',
            r'(?:only )?if (?:the )?'+ITEM+r' (?:is|remains) unopened',
            r'(?:the )?'+ITEM+r' must be unopened',
        ]
        for part in conditions:
            match=re.search(r'(?:[.,;]? | and )(?:'+part+r')$',text)
            if match:
                text=text[:match.start()].rstrip(' .,;')
                unopened=True
                break
        prefix=re.match(r'(?:only )?unopened (?:items|products|packages) (?:can be refunded|are refundable|are eligible for (?:a )?refunds?) ',text)
        if prefix:
            text='refunds '+text[prefix.end():]
            unopened=True
        match=re.search(r'[.,;]? (?:unless (?:(?:the|an) )?(?:exception )?register confirms (?:an )?extension|unless (?:a )?verified extension (?:exists|applies))$',text)
        if match:
            allow=True
            text=text[:match.start()]
        if text.endswith('no exceptions'):
            text=text[:-len('no exceptions')].rstrip(' .,;')
            allow=False
        m=re.fullmatch(r'(?:refunds? (?:are )?(?:(?:allowed|permitted|available|accepted|eligible|valid) )?(?:within|for|up to)|refund window(?: is| of|:)?|refund policy: within|the policy allows) (\d{1,6})[ -]days?(?: (?:of|after|from) (?:the )?purchase(?: date)?)?',text)
        if not m or (limit is not None and limit!=int(m[1])):
            return None
        limit=int(m[1])
    if type(limit) is not int or limit<0:
        return None
    rule=['days_since_purchase','lte',limit]
    if allow:
        rule={'any':[rule,['extension_covers_request','eq',True]]}
    if unopened:
        rule={'all':[rule,['unopened','eq',True]]}
    return rule


# Exact policy templates for common eligibility rules outside refunds.
DOMAINS = (
    (r'(?:travel )?expenses? (?:up to|at most) (\d+) (?:require|requires) a receipt',
     'amount','lte','receipt'),
    (r'subscription credits? (?:within|up to) (\d+) days? (?:require|requires) an active subscription',
     'days_since_renewal','lte','subscription_active'),
    (r'repairs? within (\d+) months? (?:require|requires) a valid warranty',
     'months_since_purchase','lte','warranty_valid'),
    (r'access for (?:up to|at most) (\d+) hours? requires mfa',
     'requested_hours','lte','mfa_enabled'),
    (r'sla credits? (?:require|requires) a verified outage of at least (\d+) minutes?',
     'downtime_minutes','gte','outage_verified'),
)


def domain_rule(text):
    t=clean(text)
    m=re.fullmatch(r'refunds (?:are )?allowed within (\d+) days only for unopened (?:items|products) with a receipt',t)
    if m:
        return {'all':[['days_since_purchase','lte',int(m[1])],['unopened','eq',True],['receipt','eq',True]]}
    m=re.fullmatch(r'warranty replacement applies within (\d+) months unless liquid damage is detected',t)
    if m:
        return {'all':[['months_since_purchase','lte',int(m[1])],['water_damage','eq',False]]}
    m=re.fullmatch(r'issue a (?:\d+)% service credit if verified monthly outage exceeds (\d+(?:\.\d+)?) hours',t)
    if m:
        return ['verified_outage_hours','gt',float(m[1])]
    for pattern,key,op,condition in DOMAINS:
        m=re.fullmatch(pattern,clean(text))
        if m:
            return {'all':[[key,op,int(m[1])],[condition,'eq',True]]}
    return None


def mandatory(rule,key):
    if isinstance(rule,list):
        return len(rule)==3 and ALIASES.get(rule[0],rule[0])==key and rule[1]=='eq' and rule[2] is True
    if 'all' in rule:
        return any(mandatory(child,key) for child in rule['all'])
    if 'any' in rule:
        return all(mandatory(child,key) for child in rule['any'])
    return False


def guard_policy(doc,rule,known):
    if known is None:
        known=prose_rule(doc['content'])
    if known is None or rule_shape(rule)!=rule_shape(known):
        raise ValueError('Model changed a recognized policy')
    text=clean(doc['content'])
    for key,pattern in [('unopened',r'\bunopened\b'),('receipt',r'\breceipts?\b')]:
        if re.search(pattern,text) and not mandatory(rule,key):
            raise ValueError('Missing or inverted eligibility condition')


# Closed grammar for independent checks of prose beyond the offline parser.
# Thresholds come from the policy. Evidence values come only from records.
PROSE_LIMITS = (
    (r'(?:a )?library renewal is allowed if the book is overdue by at most (\d+) days?', 'overdue_days','lte'),
    (r'expedited delivery is available for parcels weighing less than (\d+) kg','weight_kg','lt'),
    (r'issue a completion certificate for scores of at least (\d+) points','score_points','gte'),
    (r'only gatherings with no more than (\d+) attendees qualify for the small hall','attendees','lte'),
    (r'a storage rebate requires utilization below (\d+) percent','utilization_percent','lt'),
    (r'issue a \d+% credit if verified outage exceeds (\d+) hours','outage_hours','gt'),
)


def prose_rule(text):
    text=clean(text)
    if text=='refunds require a receipt':
        return ['receipt','eq',True]
    if text=='only unopened items qualify':
        return ['unopened','eq',True]
    m=re.fullmatch(r'reimburse travel only for claims up to (\d+) with a receipt',text)
    if m:
        return {'all':[['amount','lte',int(m[1])],['receipt','eq',True]]}
    m=re.fullmatch(r'warranty applies if under (\d+) months and no water damage',text)
    if m:
        return {'all':[['age_months','lt',int(m[1])],{'not':['water_damage','eq',True]}]}
    for pattern,key,op in PROSE_LIMITS:
        m=re.fullmatch(pattern,text)
        if m:
            return [key,op,int(m[1])]
    return None


def rule_shape(rule):
    """Conjunction and disjunction order does not change the required predicates."""
    if isinstance(rule,list):
        key,op,v=rule
        return (key,op,type(v).__name__,v)
    (op,children),=rule.items()
    if op=='not':
        return (op,rule_shape(children))
    return (op,tuple(sorted((rule_shape(child) for child in children),key=repr)))


MEASURES={
    'amount':r'(?:claim |expense )?amount(?: is| was|:)? (\d+(?:\.\d+)?)',
    'age_months':r'purchase age (\d+) months?',
    'overdue_days':r'(?:the )?book is overdue by (\d+) days?',
    'weight_kg':r'shipment weight is (\d+(?:\.\d+)?) kg',
    'score_points':r'final examination score was (\d+(?:\.\d+)?) points',
    'attendees':r'attendance confirmed at (\d+) (?:people|attendees)',
    'utilization_percent':r'measured utilization was (\d+(?:\.\d+)?) percent',
    'requested_hours':r'(?:access )?requested for (\d+) hours?',
    'days_since_renewal':r'(?:subscription )?renewed (\d+) days? ago',
    'downtime_minutes':r'(?:downtime|outage) (?:was |lasted )?(\d+) minutes?',
    'outage_hours':r'verified outage (?:was |lasted )?(\d+(?:\.\d+)?) hours?',
}


def measurements(text):
    values={}
    for clause in re.split(r'[;!\n]|\.(?!\d)',text):
        for name,pattern in MEASURES.items():
            m=re.fullmatch(pattern,clean(clause))
            if m:
                val=float(m[1]) if '.' in m[1] else int(m[1])
                if name in values and val!=values[name]:
                    raise ValueError('Conflicting measurements')
                values[name]=val
    return values
