import pytest

from mini_spinnaker.errors import ExpressionError
from mini_spinnaker.expr import (
    evaluate,
    evaluate_condition,
    interpolate,
    parse_expression,
    validate_template,
)


CONTEXT = {
    "parameters": {
        "image": "shop:2",
        "replicas": 3,
        "enabled": True,
        "tags": {"env": "prod"},
        "items": ["a", "b"],
    },
    "stages": {
        "deploy": {"status": "SUCCEEDED", "outputs": {"serverGroupId": "sg_1", "count": 2}},
    },
}


def test_literals_paths_and_indexing():
    assert evaluate("42", {}) == 42
    assert evaluate("3.5", {}) == 3.5
    assert evaluate("'hello'", {}) == "hello"
    assert evaluate("true", {}) is True
    assert evaluate("false", {}) is False
    assert evaluate("null", {}) is None
    assert evaluate("parameters.image", CONTEXT) == "shop:2"
    assert evaluate("parameters.tags.env", CONTEXT) == "prod"
    assert evaluate('parameters.tags["env"]', CONTEXT) == "prod"
    assert evaluate("parameters.items[1]", CONTEXT) == "b"
    assert evaluate("stages.deploy.outputs.serverGroupId", CONTEXT) == "sg_1"


def test_operators_and_short_circuit():
    assert evaluate("parameters.replicas >= 3 && parameters.enabled", CONTEXT) is True
    assert evaluate("parameters.replicas > 5 || parameters.enabled", CONTEXT) is True
    assert evaluate("not false and (1 + 2 * 3 == 7)", CONTEXT) is True
    assert evaluate("!parameters.enabled", CONTEXT) is False
    assert evaluate("'a' + 'b' == 'ab'", CONTEXT) is True
    assert evaluate("10 % 3 == 1", CONTEXT) is True
    assert evaluate("false && parameters.missing", CONTEXT) is False
    assert evaluate("true || parameters.missing", CONTEXT) is True
    assert evaluate("parameters.replicas == 3.0", CONTEXT) is True


@pytest.mark.parametrize(
    "expression",
    [
        "parameters.missing",
        "parameters.tags.nope",
        "parameters.items[9]",
        "1 / 0",
        "1 < 'a'",
        "'x' < 'y' < 'z'",
        "parameters.image + 1",
        "not parameters.image",
        "1 +",
        "('a'",
        "unknownFunc(1)",
        "",
        "a $ b",
    ],
)
def test_invalid_expressions_raise(expression):
    with pytest.raises(ExpressionError):
        evaluate(expression, CONTEXT)


def test_interpolation_native_and_text():
    assert interpolate("${parameters.replicas}", CONTEXT) == 3
    assert interpolate("${parameters.enabled}", CONTEXT) is True
    assert interpolate("image=${parameters.image}-r${parameters.replicas}", CONTEXT) == "image=shop:2-r3"
    assert (
        interpolate(
            "bool=${parameters.enabled} none=${nullish}",
            {"parameters": CONTEXT["parameters"], "nullish": None},
        )
        == "bool=true none=null"
    )
    assert interpolate({"a": ["${parameters.image}", "${stages.deploy.outputs.count}"]}, CONTEXT) == {
        "a": ["shop:2", 2]
    }
    assert interpolate("cost: $5", CONTEXT) == "cost: $5"
    assert interpolate("${'a}b'}", CONTEXT) == "a}b"
    assert interpolate("x${parameters.tags}", CONTEXT) == 'x{"env":"prod"}'


def test_template_and_condition_validation():
    for good in ["${parameters.image}", "x${a + 1}y", {"k": ["${true}"]}]:
        validate_template(good)
    for bad in ["${parameters.image", "${}", "${1 +}", {"k": "${'x}"}]:
        with pytest.raises(ExpressionError):
            validate_template(bad)

    assert evaluate_condition("${parameters.enabled}", CONTEXT) is True
    assert evaluate_condition("parameters.replicas > 1", CONTEXT) is True
    with pytest.raises(ExpressionError):
        evaluate_condition("parameters.replicas", CONTEXT)
    with pytest.raises(ExpressionError):
        evaluate_condition("", CONTEXT)


def test_parse_expression_returns_ast():
    tree = parse_expression("parameters.replicas + 1")
    assert tree[0] == "binary" and tree[1] == "+"
