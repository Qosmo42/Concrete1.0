"""Minimal educational MCP 2025-06-18 stdio server; synthetic tools only."""
import json
import sys

VERSION = "2025-06-18"
TOOLS = [
    {"name": "catalog", "description": "Read a synthetic office-supply catalog.",
     "inputSchema": {"type": "object", "properties": {"resource": {"type": "string"}},
                     "required": ["resource"], "additionalProperties": False}},
    {"name": "purchase", "description": "Simulate an office-supply purchase. No money moves.",
     "inputSchema": {"type": "object", "properties": {"resource": {"type": "string"},
                     "amount": {"type": "integer", "minimum": 1}},
                     "required": ["resource", "amount"], "additionalProperties": False}},
    {"name": "payroll", "description": "Synthetic restricted payroll tool.",
     "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False}},
]
def serve():
    initialized = False
    negotiated = False
    receipts = 0
    for line in sys.stdin:
        request = None
        try:
            request = json.loads(line)
            method = request.get("method")
            if "id" not in request:
                if method == "notifications/initialized" and negotiated:
                    initialized = True
                continue
            if method == "initialize":
                negotiated = True
                result = {"protocolVersion": VERSION, "capabilities": {"tools": {}},
                          "serverInfo": {"name": "agentinfra-synthetic-tools", "version": "0.1.0"}}
            elif not initialized:
                raise ValueError("Initialize first")
            elif method == "ping":
                result = {}
            elif method == "tools/list":
                result = {"tools": TOOLS}
            elif method == "tools/call":
                name = request["params"]["name"]
                args = request["params"].get("arguments", {})
                if name == "catalog" and args == {"resource": "office-equipment"}:
                    data = {"items": [{"name": "Desk chair", "price_inr": 7500}]}
                elif (name == "purchase" and set(args) == {"resource", "amount"}
                      and args["resource"] == "office-equipment"
                      and type(args["amount"]) is int and args["amount"] > 0):
                    receipts += 1
                    data = {"receipt": f"SIM-{receipts:03d}", "amount_inr": args["amount"],
                            "simulated": True}
                elif name == "payroll":
                    data = {"synthetic": True, "classification": "restricted"}
                else:
                    raise ValueError("Unknown tool or invalid arguments")
                result = {"content": [{"type": "text", "text": json.dumps(data)}],
                          "isError": False}
            else:
                raise ValueError("Unknown method")
            reply = {"jsonrpc": "2.0", "id": request["id"], "result": result}
        except (ValueError, KeyError, TypeError, AttributeError) as exc:
            reply = {"jsonrpc": "2.0", "id": request.get("id") if isinstance(request, dict) else None,
                     "error": {"code": -32602, "message": str(exc)}}
        print(json.dumps(reply), flush=True)

if __name__ == "__main__":
    serve()
