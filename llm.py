import os, json
MODEL = os.getenv("MODEL", "claude-sonnet-5-5")

def available(): return bool(os.getenv("ANTHROPIC_API_KEY"))

def chat_tools(system, text, tools, run_tool, max_turns=4):
    import anthropic
    c = anthropic.Anthropic(); msgs = [{"role": "user", "content": text}]
    for _ in range(max_turns):
        r = c.messages.create(model=MODEL, max_tokens=600, system=system, tools=tools, messages=msgs)
        if r.stop_reason != "tool_use":
            return "".join(b.text for b in r.content if b.type == "text")
        msgs.append({"role": "assistant", "content": r.content})
        msgs.append({"role": "user", "content": [{"type": "tool_result", "tool_use_id": b.id,
                     "content": json.dumps(run_tool(b.name, b.input))} for b in r.content if b.type == "tool_use"]})
    return ""
