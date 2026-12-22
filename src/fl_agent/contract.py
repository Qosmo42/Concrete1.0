import json
import math
import re
from pathlib import Path

class ContractError(ValueError):
    pass

def validate(schema, value, path="args"):
    kind = schema.get("type")
    okay = {"object":lambda:isinstance(value,dict),"array":lambda:isinstance(value,list),"string":lambda:isinstance(value,str),
            "integer":lambda:isinstance(value,int) and not isinstance(value,bool),"number":lambda:isinstance(value,(int,float)) and not isinstance(value,bool) and math.isfinite(value),"boolean":lambda:isinstance(value,bool)}
    if kind and (kind not in okay or not okay[kind]()):raise ContractError(path+" must be "+kind)
    if "enum" in schema and value not in schema["enum"]:raise ContractError(path+" must be one of "+str(schema["enum"]))
    if kind in ("integer","number"):
        if "minimum" in schema and value<schema["minimum"]:raise ContractError(path+" is below minimum")
        if "maximum" in schema and value>schema["maximum"]:raise ContractError(path+" exceeds maximum")
    if kind=="string":
        if "\x00" in value or len(value)>schema.get("maxLength",4096):raise ContractError(path+" contains NUL or is too long")
        if schema.get("pattern") and not re.fullmatch(schema["pattern"],value):raise ContractError(path+" does not match required format")
    if kind=="object":
        props=schema.get("properties",{})
        missing=set(schema.get("required",[]))-set(value)
        if missing:raise ContractError(path+" missing "+", ".join(sorted(missing)))
        if schema.get("additionalProperties") is False and set(value)-set(props):raise ContractError(path+" has unknown fields: "+", ".join(sorted(set(value)-set(props))))
        if len(value)<schema.get("minProperties",0):raise ContractError(path+" must not be empty")
        for k,v in value.items():
            if k in props:validate(props[k],v,path+"."+k)
    if kind=="array":
        if len(value)>schema.get("maxItems",1000000):raise ContractError(path+" exceeds maximum item count")
        if len(value)<schema.get("minItems",0):raise ContractError(path+" has too few items")
        for i,v in enumerate(value):validate(schema.get("items",{}),v,path+"[%d]"%i)
    return value

def load_registry(directory=None):
    directory=Path(directory) if directory else Path(__file__).parent/"resources"
    return json.loads((directory/"operations.json").read_text(encoding="utf-8"))["operations"]
