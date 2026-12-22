import math
import pytest
from fl_agent.contract import ContractError,load_registry,validate

@pytest.mark.parametrize("value",[True,None,"0",-1,1.5,float("nan"),float("inf")])
def test_index_rejects_wrong_values(value):
    with pytest.raises(ContractError):validate(load_registry()["channel.get"]["arguments"],{"index":value})

@pytest.mark.parametrize("args",[{"index":0,"values":{}},{"index":0,"values":{"volume":1.1}},{"index":0,"values":{"volume":float("nan")}},{"index":0,"values":{"muted":1}},{"index":0,"values":{"bad":1}},{"values":{"volume":.5}},{"index":0,"surprise":1,"values":{"volume":.5}}])
def test_channel_validation_before_mutation(args):
    with pytest.raises(ContractError):validate(load_registry()["channel.set"]["arguments"],args)

@pytest.mark.parametrize("bits",["","102","foo","1"*1025])
def test_bad_steps(bits):
    with pytest.raises(ContractError):validate(load_registry()["pattern.steps.set"]["arguments"],{"index":0,"steps":bits})

def test_all_specs_well_formed():
    specs=load_registry();assert len(specs)>=40
    for name,spec in specs.items():
        assert name and spec["implementation"] in ("implemented","unsupported")
        assert spec["arguments"]["additionalProperties"] is False
        if spec["implementation"]=="unsupported":assert spec["gap"]

def test_no_fake_render_support():
    for name in ("render.master","render.stems","patcher.graph"):
        assert load_registry()[name]["implementation"]=="unsupported"
