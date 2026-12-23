# Jarvis - personal voice assistant (Windows)

The local LLM (Ollama) decides **everything**: it answers questions itself, and for tasks it
picks tools (apps, web, files, volume, documents, WhatsApp/Gmail...), reads the results,
recovers from errors, and replies. There is no fixed command list.

## Setup
1. **Ollama** - install from ollama.com, then once: `ollama pull qwen2.5:7b-instruct-q4_K_M`
   (Ollama runs in the background automatically. If `ollama serve` says the port is already
   in use, that means it IS running - don't start it again.)
2. `python -m venv venv` -> `venv\Scripts\activate` -> `pip install -r requirements.txt`
3. **Run `python diagnose.py` first** - it checks packages, Ollama, and shows what the model decides for 8 typical
   requests (`--launch` also really opens Notepad). Fix anything marked FAIL.
4. Run: `python main.py` (or double-click `run_assistant.bat`). The sidebar shows whether Ollama is connected.

## Using it
Say **"Hey Jarvis"**, wait for the beep, speak. Or click **Speak now**, or type.
After a reply it keeps listening ~8 s - just talk, no wake word needed (switch it off in the sidebar).

Try: "what's the capital of Australia" / "open spotify" / "open whatsapp in chrome of me@gmail.com" /
"play Believer on youtube" / "turn the volume down" / "weather in Mysuru" / "what's 18% of 2450" /
"make a 6 slide ppt on solar energy and send it to Nidhi on whatsapp" / "summarize my latest pdf".

**Stop**: the red Stop button or `Esc` silences speech and aborts the task instantly.
**Quit**: the Quit button (or closing the window) stops everything, including speech and the automation browser.
Sends / deletes / overwrites always ask you first - answer by voice ("yes" / "no") or the buttons.

## Personal memory
Tell it things ("remember that Nidhi's WhatsApp name is Nidhi N", "my chrome account is x@gmail.com")
and it saves them; it uses them in every later conversation. Open **What I remember** to view/add/delete.
Stored in `C:\Users\<you>\Assistant\memory.json` (outside the project, so updates never wipe it).
It refuses to store passwords, OTPs, PINs or card numbers. Activity log: `Assistant\activity_log.jsonl`.

## One-time setup for sending
- **WhatsApp (text)** works the way you'd do it by hand, in YOUR Chrome where WhatsApp Web is already logged in:
  open Chrome in your account -> WhatsApp Web -> search the person (Ctrl+Alt+/) -> open the top result -> paste the message -> Enter.
  Hands off keyboard and mouse for ~20 s while it runs. It uses the TOP search result, so say a distinctive name; if you've
  told Jarvis the person's number it opens the chat directly instead. It can't see delivery - glance at WhatsApp.
  **Files** go through the separate automation Chrome (scan the QR code once).
- **Which Chrome profile?** "open chrome in you@gmail.com" is matched to the profile signed in as that email.
  `python diagnose.py` shows what it found (section 4b). Tell Jarvis once "my WhatsApp Chrome account is you@gmail.com" and it remembers.
- **Gmail**: without setup it opens a ready-to-send draft in Chrome. For fully automatic sending:
  Google Cloud Console -> enable Gmail API -> OAuth Desktop credentials -> save as `credentials.json` here.
- **Claude/ChatGPT/Gemini via browser**: only used when you ask for them by name; log in once in that window.

## Settings worth knowing (config.py)
`DEFAULT_CITY` (weather), `WHISPER_LANGUAGE = "en"` (more accurate if you speak English),
`OLLAMA_MODEL`, `FOLLOW_UP_SECONDS`, `MAX_SPOKEN_CHARS` (longer answers are shown, only the start is read out).

## If something misbehaves
- Every decision and tool result is logged to `C:\Users\<you>\Assistant\debug.log` - paste its last lines when reporting a problem.
- **Red LLM dot**: start Ollama / run the `ollama pull` line shown.
- **Mic level bar flat**: choose the right Microphone in the sidebar.
- **Wake word never fires**: raise "Wake word sensitivity" (watch the Wake word score bar).
- **Cuts you off / never stops recording**: adjust "Mic sensitivity".
- Browser skills (WhatsApp/AI sites) depend on the sites' page layout; if one stops working the
  selectors at the top of `skills/whatsapp.py` / `skills/browser_ai.py` are the place to update.

## Layout
`main.py` -> `ui/app.py` (window) -> `core/engine.py` (mic, wake word, follow-up, voice confirm)
-> `core/agent.py` (LLM: decide -> args -> run -> answer, all constrained JSON so it can't just *claim* it did something) -> `core/tools.py` (27 tools) -> `skills/*` (the actual actions).
`core/memory.py` personal memory, `core/tts.py` speech with Stop, `core/llm.py` Ollama wrapper.
