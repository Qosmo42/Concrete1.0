import argparse
import json
from .runtime import Harness, SCENARIOS, evaluate

def main():
    parser = argparse.ArgumentParser(description="AgentInfra local educational runtime")
    sub = parser.add_subparsers(dest="command", required=True)
    demo = sub.add_parser("demo", help="Run a single deterministic scenario")
    demo.add_argument("--scenario", choices=SCENARIOS, default="normal")
    demo.add_argument("--json", action="store_true")
    sub.add_parser("eval", help="Evaluate every scenario")
    web = sub.add_parser("serve", help="Launch local control-plane dashboard")
    web.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    if args.command == "demo":
        result = Harness().run(SCENARIOS[args.scenario])
        if args.json:
            print(json.dumps(result, indent=2))
        else:
            print(f'AgentInfra | {result["scenario"]}')
            for event in result["events"]:
                print(f'{event["step"]:02} | {event["stage"]:14} | {event["status"]:8} | {event["message"]}')
            print(f'EXPECTED {result["expected"]} | RESULT {result["reason"]} | {"PASS" if result["pass"] else "FAIL"}')
        raise SystemExit(0 if result["pass"] else 1)
    elif args.command == "eval":
        results = evaluate()
        for r in results:
            print(f'{"PASS" if r["pass"] else "FAIL"} | {r["scenario"]:30} | {r["reason"]}')
        print(f'{sum(r["pass"] for r in results)}/{len(results)} evaluations passed')
        raise SystemExit(0 if all(r["pass"] for r in results) else 1)
    else:
        from .dashboard import serve
        serve(args.port)

if __name__ == "__main__":
    main()
