# Schemas

Generated from `agent_inspector/models.py` with Pydantic v2.

- `agent_profile.schema.json`
- `run_trace.schema.json`
- `finding.schema.json`

Regenerate after changing the models:

```text
python -c "import json; from pathlib import Path; from agent_inspector.models import AgentProfile, RunTrace, Finding; [Path('schemas/'+n+'.schema.json').write_text(json.dumps(m.model_json_schema(), indent=2)+chr(10)) for n,m in [('agent_profile',AgentProfile),('run_trace',RunTrace),('finding',Finding)]]"
```
