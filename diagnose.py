"""
Checks every link in the chain and tells you what's wrong.
    python diagnose.py            (safe: runs nothing on your PC)
    python diagnose.py --launch   (also really opens Notepad to test app launching)
"""
import importlib
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
bad = []


def check(label, ok, detail=""):
    print(("  OK    " if ok else "  FAIL  ") + label + (f"  - {detail}" if detail else ""))
    if not ok:
        bad.append(label)


print("\n1. Python packages")
for mod in ("customtkinter", "ollama", "sounddevice", "faster_whisper", "openwakeword", "numpy", "requests",
            "bs4", "pptx", "docx", "pypdf", "psutil", "pyautogui", "selenium", "pycaw", "screen_brightness_control"):
    try:
        importlib.import_module(mod)
        check(mod, True)
    except Exception as e:
        check(mod, False, f"pip install it ({str(e)[:60]})")

print("\n2. Ollama + model")
import config
from core import llm
from core.memory import MemoryStore
ok, msg = llm.health()
check("Ollama / model", ok, msg)

if ok:
    print("\n3. What does the model DECIDE for typical requests? (nothing is executed)")
    from core.agent import Agent
    from core.context import SessionContext
    agent = Agent(lambda *a, **k: None, lambda t: None, lambda p: "yes", lambda: False, SessionContext(), MemoryStore())
    cases = [("hello, how are you", "answer"), ("open chrome", "open_app"), ("open spotify", "open_app"),
             ("open whatsapp web in chrome of me@gmail.com", "open_website"),
             ("message chomu hi on whatsapp", "send_whatsapp"), ("what is the weather in Mysuru", "get_weather"), ("open chrome in me@gmail.com", "open_app"),
             ("msg chomu hi", "send_whatsapp"), ("always use me@gmail.com for whatsapp", "remember"),
             ("who is the prime minister of India", "web_search"), ("set the volume to 30", "volume")]
    right = 0
    for text, want in cases:
        try:
            t0 = time.time()
            action, args = agent.plan_preview(text)
            good = action == want
            right += good
            check(f'"{text}"', good, f"chose {action} {args}  ({time.time() - t0:.1f}s)" + ("" if good else f"  expected {want}"))
        except Exception as e:
            check(f'"{text}"', False, str(e)[:100])
    print(f"\n   Model made the right call {right}/{len(cases)} times.")
    if right < len(cases) - 2:
        print("   -> This model struggles. Try:  ollama pull gemma4:e4b   then set OLLAMA_MODEL in config.py")

if "--launch" in sys.argv:
    print("\n4. Real app launch test")
    from skills.app_control import open_app
    r = open_app("notepad")
    check("open notepad", r["success"] and not r.get("unconfirmed"), r.get("output") or r.get("error"))

print("\n4b. Chrome profiles (so 'open chrome in <your email>' can pick the right one)")
try:
    import re as _re
    from skills.app_control import chrome_profiles, chrome_profile_for
    profs = chrome_profiles()
    check("Chrome profiles found", bool(profs), "; ".join(f"{k}: {v['name']} {sorted(v['emails'])}" for k, v in profs.items()))
    mem = " ".join(i["text"] for i in MemoryStore().all()) if ok else ""
    for email in sorted(set(_re.findall(r"[\w.+-]+@[\w-]+\.[\w.]+", mem))):
        f = chrome_profile_for(email)
        check(f"profile for {email}", bool(f), f or "NOT FOUND - Chrome will show its profile picker")
except Exception as e:
    check("Chrome profiles", False, str(e)[:80])

print("\n5. Microphones")
try:
    import sounddevice as sd
    inputs = [d["name"] for d in sd.query_devices() if d["max_input_channels"] > 0]
    check("input devices", bool(inputs), ", ".join(inputs[:3]))
except Exception as e:
    check("sounddevice", False, str(e)[:80])

print(f"\nDebug log of every decision/tool result: {config.DEBUG_LOG}")
print("ALL GOOD" if not bad else f"\n{len(bad)} problem(s): " + "; ".join(bad))
