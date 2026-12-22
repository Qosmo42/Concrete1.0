from agent.planner import _tool_schemas
from evals.shadow_mode import _stops_remaining_cases


def test_submit_plan_schema_is_openai_strict_compatible():
    submit = next(s["function"] for s in _tool_schemas() if s["function"]["name"] == "submit_plan")
    schema = submit["parameters"]

    def check(node, path="$" ):
        if isinstance(node, dict):
            if node.get("type") == "object" and isinstance(node.get("properties"), dict):
                assert node.get("additionalProperties") is False, path
                assert set(node.get("required", [])) == set(node["properties"]), path
            for key, value in node.items():
                check(value, f"{path}.{key}")
        elif isinstance(node, list):
            for index, value in enumerate(node):
                check(value, f"{path}[{index}]")

    check(schema)


def test_per_case_call_limit_does_not_stop_remaining_shadow_cases():
    assert not _stops_remaining_cases("budget cap reached: per-case maximum of 6 API calls reached")
    assert _stops_remaining_cases("global spend cap reached")
    assert _stops_remaining_cases("per-run spend cap reached")
