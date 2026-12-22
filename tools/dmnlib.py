from xml.sax.saxutils import escape as esc
NS='https://www.omg.org/spec/DMN/20230324/MODEL/'
def itemdef(id_, name, comps=None, typeref=None, allowed=None):
    if comps:
        inner=''.join('<itemComponent id="%s-%s" name="%s"><typeRef>%s</typeRef></itemComponent>'%(id_,n,n,t) for n,t in comps)
        return '<itemDefinition id="%s" name="%s">%s</itemDefinition>'%(id_,name,inner)
    if allowed:
        return '<itemDefinition id="%s" name="%s"><typeRef>%s</typeRef><allowedValues><text>%s</text></allowedValues></itemDefinition>'%(id_,name,typeref,esc(allowed))
    return '<itemDefinition id="%s" name="%s"><typeRef>%s</typeRef></itemDefinition>'%(id_,name,typeref)
def inputdata(id_, name, typeref):
    return '<inputData id="%s" name="%s"><variable id="%s-v" name="%s" typeRef="%s"/></inputData>'%(id_,name,id_,name,typeref)
def table(id_, name, typeref, requires, inputs, outputs, rows, hit='UNIQUE', output_label=None):
    """requires: list of (kind,id) kind in input|decision ; inputs: [(label, expr, typeRef)] ; rows: [([entries],[outs])]"""
    reqs=''.join('<informationRequirement id="%s-req-%s"><%s href="#%s"/></informationRequirement>'%(id_,r,'requiredInput' if k=='input' else 'requiredDecision',r) for k,r in requires)
    ins=''.join('<input id="%s-in%d" label="%s"><inputExpression id="%s-ie%d" typeRef="%s"><text>%s</text></inputExpression></input>'%(id_,i,esc(l),id_,i,t,esc(e)) for i,(l,e,t) in enumerate(inputs))
    outs=''.join(('<output id="%s-out%d" label="%s"%s/>'%(id_,i,esc(l),'' if len(outputs)==1 else ' typeRef="%s"'%t)) for i,(l,t) in enumerate(outputs))
    rs=''
    for n,(ie,oe) in enumerate(rows):
        rs+='<rule id="%s-r%d">'%(id_,n)+''.join('<inputEntry id="%s-r%d-i%d"><text>%s</text></inputEntry>'%(id_,n,i,esc(e)) for i,e in enumerate(ie))+''.join('<outputEntry id="%s-r%d-o%d"><text>%s</text></outputEntry>'%(id_,n,i,esc(e)) for i,e in enumerate(oe))+'</rule>'
    return ('<decision id="%s" name="%s"><variable id="%s-v" name="%s" typeRef="%s"/>%s<decisionTable id="%s-dt" hitPolicy="%s">%s%s%s</decisionTable></decision>'
            %(id_,name,id_,name,typeref,reqs,id_,hit,ins,outs,rs))
def literal(id_, name, typeref, requires, expr):
    reqs=''.join('<informationRequirement id="%s-req-%s"><%s href="#%s"/></informationRequirement>'%(id_,r,'requiredInput' if k=='input' else 'requiredDecision',r) for k,r in requires)
    return '<decision id="%s" name="%s"><variable id="%s-v" name="%s" typeRef="%s"/>%s<literalExpression id="%s-le"><text>%s</text></literalExpression></decision>'%(id_,name,id_,name,typeref,reqs,id_,esc(expr))
def model(name, namespace, parts):
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<definitions xmlns="%s" xmlns:feel="https://www.omg.org/spec/DMN/20230324/FEEL/" id="%s" name="%s" namespace="%s">\n  '%(NS,name.replace(' ','-').lower(),name,namespace)
            +'\n  '.join(parts)+'\n</definitions>\n')
