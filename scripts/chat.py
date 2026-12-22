"""
Chat with a trained MiniLLM in the terminal (no training happens here).

    python -m scripts.chat
    python -m scripts.chat --temperature 0.8 --top-k 40 --show-tokens
    python -m scripts.chat --prompt "What is 20% off $150?"     # one-shot

Commands inside the chat:  /reset  clears history,  /quit  exits.
"""
import argparse
import json

from minillm.inference import InferenceEngine
from minillm.tools.agent import AgentSettings, ChatAgent


def show(events, show_tokens: bool) -> str:
    final = ""
    for e in events:
        t = e["type"]
        if t == "token" and show_tokens:
            print(f"[{e['text']!r} p={e['prob']:.2f}]", end=" ", flush=True)
        elif t == "phase_start" and show_tokens:
            print(f"\n  -- generation {e['phase']} (prompt {e['prompt_tokens']} tokens) --")
        elif t == "tool_call":
            print(f"\n  🔧 tool call: {e.get('name')} {json.dumps(e.get('arguments'))}  (raw: {e['raw']})")
        elif t == "tool_result":
            print(f"  📦 result:    {json.dumps(e['result'])}")
        elif t in ("error", "warning"):
            print(f"  ⚠️  {t}: {e['message']}")
        elif t == "final":
            final = e["content"]
    print(f"\nMiniLLM: {final}\n")
    return final


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--checkpoint", default=None, help="path to a .pt file or checkpoint directory")
    ap.add_argument("--device", default="cpu", choices=["auto", "mps", "cuda", "cpu"])
    ap.add_argument("--temperature", type=float, default=0.3)
    ap.add_argument("--top-k", type=int, default=20)
    ap.add_argument("--max-new-tokens", type=int, default=160)
    ap.add_argument("--no-tools", action="store_true")
    ap.add_argument("--show-tokens", action="store_true")
    ap.add_argument("--prompt", default=None)
    a = ap.parse_args()

    engine = InferenceEngine.from_checkpoint(a.checkpoint, a.device)
    info = engine.info()
    print(f"Loaded {info['num_parameters']:,}-parameter model (step {info['checkpoint']['step']}, "
          f"val loss {info['checkpoint']['val_loss']:.3f}) on {info['device_description']}")
    agent = ChatAgent(engine)
    s = AgentSettings(max_new_tokens=a.max_new_tokens, temperature=a.temperature, top_k=a.top_k,
                      use_tools=not a.no_tools)

    if a.prompt:
        show(agent.run([{"role": "user", "content": a.prompt}], s), a.show_tokens)
        return
    history = []
    while True:
        try:
            user = input("You: ").strip()
        except (EOFError, KeyboardInterrupt):
            break
        if user in ("/quit", "/exit"):
            break
        if user == "/reset":
            history = []
            print("(history cleared)")
            continue
        if not user:
            continue
        history.append({"role": "user", "content": user})
        reply = show(agent.run(history, s), a.show_tokens)
        history.append({"role": "assistant", "content": reply})


if __name__ == "__main__":
    main()
