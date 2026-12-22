"""Tool-calling tests:  pytest tests/test_tools.py -v"""
import pytest

from minillm.tools import ToolValidationError, build_default_registry
from minillm.tools.agent import ToolCallParseError, parse_tool_call

REG = build_default_registry()


def test_parse_valid_call():
    c = parse_tool_call('{"name":"calculate_price","arguments":{"price":150,"discount":20}}')
    assert c == {"name": "calculate_price", "arguments": {"price": 150, "discount": 20}}


@pytest.mark.parametrize("raw", ['{"name": "x"', "not json", '["list"]', '{"arguments":{}}', '{"name":"a"} extra'])
def test_parse_rejects_garbage(raw):
    with pytest.raises(ToolCallParseError):
        parse_tool_call(raw)


def test_calculate_price():
    assert REG.execute("calculate_price", {"price": 150, "discount": 20})["final_price"] == 120.0


@pytest.mark.parametrize("args", [{"price": 100}, {"price": "100", "discount": 5}, {"price": 100, "discount": 150},
                                  {"price": 1, "discount": 1, "evil": "rm -rf /"}, {"price": True, "discount": 3}])
def test_validation_rejects_bad_arguments(args):
    with pytest.raises(ToolValidationError):
        REG.validate_arguments("calculate_price", args)


def test_unknown_tool_is_never_executed():
    with pytest.raises(ToolValidationError):
        REG.execute("__import__('os').system", {})


def test_blockchain_info_aliases():
    assert REG.execute("get_blockchain_information", {"topic": "PoS"})["topic"] == "proof of stake"
    assert "error" in REG.execute("get_blockchain_information", {"topic": "cooking"})


def test_get_courses():
    assert len(REG.execute("get_courses", {})["courses"]) == 4
