"""
Everything the assistant can DO, described so the LLM can pick tools itself.
Add a tool here and the model can use it in any combination with the others.
"""
import inspect
import os


def _b(v):
    return str(v).strip().lower() in ("true", "1", "yes", "y")


def call(fn, args, **extra):
    """Call a skill with the model's arguments, tolerating missing/extra/misnamed ones."""
    params = inspect.signature(fn).parameters
    var_kw = any(p.kind == p.VAR_KEYWORD for p in params.values())
    kwargs = {k: v for k, v in {**args, **extra}.items() if (k in params or var_kw) and v is not None}
    named = {n: p for n, p in params.items() if p.kind not in (p.VAR_POSITIONAL, p.VAR_KEYWORD)}
    missing = [n for n, p in named.items() if p.default is inspect.Parameter.empty and n not in kwargs]
    unknown = [k for k in args if k not in params]
    if len(missing) == 1 and len(unknown) == 1:                    # model used a different arg name
        kwargs[missing[0]] = args[unknown[0]]
        missing = []
    if missing:
        return {"success": False, "error": "Missing information: " + ", ".join(missing)}
    return fn(**kwargs)


def S(desc, enum=None):
    p = {"type": "string", "description": desc}
    if enum:
        p["enum"] = enum
    return p


def I(desc):
    return {"type": "integer", "description": desc}


def B(desc):
    return {"type": "boolean", "description": desc}


class Tool:
    def __init__(self, name, description, props, required, run, confirm=None, check=None):
        self.name, self.run, self.confirm, self.check = name, run, confirm, check
        self.schema = {"type": "function", "function": {
            "name": name, "description": description,
            "parameters": {"type": "object", "properties": props, "required": required}}}


def build_tools():
    from skills import app_control as app
    from skills import calc, content_files as cf, files, summarize, system_control as sysc, web
    from skills.browser_ai import ask_web_ai
    from skills.gmail_send import send_gmail
    from skills.whatsapp import send_whatsapp

    tools = []

    def add(name, desc, props, required, run, confirm=None, check=None):
        tools.append(Tool(name, desc, props, required, run, confirm, check))

    # ---- apps & web -------------------------------------------------------
    add("open_app", "Open an installed program (chrome, spotify, notepad, word, vscode, settings...). For Chrome, "
        "pass account to open it directly in that Google account's profile (no profile picker).",
        {"name": S("App name only, e.g. chrome, spotify"),
         "account": S("Google account email whose Chrome profile to open (optional, Chrome only)")},
        ["name"], lambda a, c: call(app.open_app, a))
    add("open_website", "Open a website in a browser. url may be a full URL, a domain, or a site name like "
        "'youtube' or 'whatsapp web'. To use one Google account's Chrome profile, pass that account's email.",
        {"url": S("URL, domain or site name (never an email address)"), "browser": S("chrome, edge, firefox or brave (optional)"),
         "account": S("Google account email whose Chrome profile to use (optional)")},
        ["url"], lambda a, c: call(app.open_website, a))
    add("play_youtube", "Search YouTube and play the best match (songs, videos).",
        {"query": S("What to play"), "account": S("Google account email for the Chrome profile (optional)")},
        ["query"], lambda a, c: call(web.play_youtube, a))
    add("web_search", "Search the web. Use for news, prices, scores, facts that may have changed, anything recent.",
        {"query": S("Search query")}, ["query"], lambda a, c: call(web.web_search, a))
    add("fetch_webpage", "Read the text of a web page.", {"url": S("Page URL")}, ["url"],
        lambda a, c: call(web.fetch_webpage, a))
    add("get_weather", "Current weather and a short forecast for a city.",
        {"city": S("City name (optional if a default city is set)")}, [], lambda a, c: call(web.get_weather, a))
    add("calculate", "Evaluate arithmetic exactly (use this instead of doing maths in your head).",
        {"expression": S("e.g. 12.5*8 + sqrt(144)")}, ["expression"], lambda a, c: call(calc.calculate, a))

    # ---- system -----------------------------------------------------------
    add("volume", "Change the speaker volume.",
        {"action": S("set, up, down, mute or unmute", ["set", "up", "down", "mute", "unmute"]),
         "level": I("0-100 for set; amount to change for up/down (default 10)")},
        ["action"], lambda a, c: call(sysc.volume, a))
    add("brightness", "Change the screen brightness.",
        {"action": S("set, up or down", ["set", "up", "down"]), "level": I("0-100, or change amount for up/down")},
        ["action"], lambda a, c: call(sysc.brightness, a))
    add("media", "Control whatever media is playing.",
        {"action": S("play_pause, next or previous", ["play_pause", "next", "previous"])},
        ["action"], lambda a, c: call(sysc.media, a))
    add("system_info", "Battery, RAM, CPU or disk status of this laptop.",
        {"what": S("battery, ram, cpu, disk or all")}, [], lambda a, c: call(sysc.system_info, a))

    # ---- files ------------------------------------------------------------
    add("find_files", "Find files by name in Desktop, Documents, Downloads etc.",
        {"name": S("Words from the file name"), "folder": S("Limit to this folder (optional)")},
        ["name"], lambda a, c: call(files.find_files, a))
    add("open_path", "Open a file or folder with its default app.", {"path": S("File or folder path")},
        ["path"], lambda a, c: call(files.open_path, a))
    add("read_file", "Read the text of a txt, pdf, docx, pptx, code or data file.",
        {"path": S("File path")}, ["path"], lambda a, c: call(files.read_file, a))
    add("write_file", "Create or overwrite a text/code file.",
        {"path": S("File path (a bare name saves in the assistant's Outputs folder)"), "content": S("Full file content")},
        ["path", "content"], lambda a, c: call(files.write_file, a),
        confirm=lambda a: (f"overwrite {os.path.basename(files.resolve_path(a.get('path', '')))}"
                           if os.path.exists(files.resolve_path(a.get("path", ""))) else None))
    add("file_operation", "Move, copy or delete (to a recoverable trash) a file or folder, or create a folder.",
        {"action": S("move, copy, delete or create_folder", ["move", "copy", "delete", "create_folder"]),
         "path": S("Source path"), "destination": S("Destination for move/copy")},
        ["action", "path"], lambda a, c: call(files.file_operation, a),
        confirm=lambda a: (f"{a.get('action')} {a.get('path')}" if str(a.get("action")).lower() in ("delete", "move") else None))
    add("summarize_document", "Summarise a long file (pdf, docx, txt...) or web page, however large.",
        {"source": S("File path or URL"), "focus": S("What to focus on (optional)")},
        ["source"], lambda a, c: call(summarize.summarize_document, a))

    # ---- creating documents -----------------------------------------------
    def _text_for(a, c):
        return c.scratch.get("last_ai_text") if _b(a.get("use_web_ai_text")) else None

    add("make_presentation", "Create a designed PowerPoint (.pptx) on any topic; the file is saved and its path "
        "is returned. Optionally base it on a file/URL or on text just fetched from a web AI.",
        {"topic": S("What the presentation is about"), "slides": I("Total slides incl. title (default 6)"),
         "source": S("File path or URL to base it on (optional)"),
         "use_web_ai_text": B("True to build it from the last ask_web_ai answer"),
         "notes": S("Extra instructions: audience, tone, focus (optional)")},
        ["topic"], lambda a, c: call(cf.make_presentation, a, source_text=_text_for(a, c)))
    add("make_document", "Write a Word document (.docx): assignment, report, essay, letter, notes. Returns its path.",
        {"topic": S("Subject"), "instructions": S("Length, level, format, requirements (optional)"),
         "source": S("File path or URL to base it on (optional)"),
         "use_web_ai_text": B("True to build it from the last ask_web_ai answer")},
        ["topic"], lambda a, c: call(cf.make_document, a, source_text=_text_for(a, c)))

    def _web_ai(a, c):
        res = call(ask_web_ai, a)
        if res.get("success"):
            c.scratch["last_ai_text"] = res["output"]
        return res
    add("ask_web_ai", "Ask Claude, ChatGPT or Gemini in the browser. ONLY when the user explicitly asks for one "
        "of them; otherwise write content yourself.",
        {"provider": S("claude, chatgpt or gemini", ["claude", "chatgpt", "gemini"]), "prompt": S("What to ask")},
        ["prompt"], _web_ai)

    # ---- sending ----------------------------------------------------------
    add("send_whatsapp", "Send a WhatsApp message through the user's own logged-in Chrome: opens WhatsApp Web, "
        "searches the contact by name (or uses the phone number if known) and sends. Files use the automation "
        "browser. The system asks the user to confirm; do not ask yourself.",
        {"contact": S("Contact's name"), "phone": S("Contact's WhatsApp number, digits (from saved notes or the user)"),
         "message": S("Text to send"), "file_path": S("Path of a file to attach, e.g. from make_presentation"),
         "account": S("Google account email whose Chrome profile has WhatsApp Web logged in (from saved notes)")},
        ["contact"], lambda a, c: call(send_whatsapp, a),
        confirm=lambda a: f"send a WhatsApp message to {a.get('contact') or a.get('phone') or 'that contact'}"
                          + (" with a file attached" if a.get("file_path") else ""),
        check=lambda a: ("Who should I message?" if not (a.get("contact") or a.get("phone"))
                         else "What should the message say?" if not (a.get("message") or a.get("file_path")) else None))
    add("send_gmail", "Send an email (with optional attachment). The system asks the user to confirm.",
        {"to": S("Recipient email address"), "subject": S("Subject"), "body": S("Message body"),
         "attachment_path": S("File to attach (optional)"),
         "account": S("Google account email to use for the draft (optional)")},
        ["to"], lambda a, c: call(send_gmail, a),
        confirm=lambda a: f"send an email to {a.get('to') or 'them'}")

    # ---- developer --------------------------------------------------------
    add("open_in_vscode", "Open a file or folder in VS Code.", {"path": S("File or folder")},
        ["path"], lambda a, c: call(app.open_in_vscode, a))
    add("run_script", "Run a Python script and return its output.", {"path": S("Path to the .py file")},
        ["path"], lambda a, c: call(app.run_script, a), confirm=lambda a: f"run the script {a.get('path')}")

    # ---- personal memory --------------------------------------------------
    def _remember(a, c):
        try:
            _item, new = c.memory.add(a.get("fact", ""), a.get("category", "general"))
        except ValueError as e:
            return {"success": False, "error": str(e)}
        return {"success": True, "output": "Saved." if new else "I already had that noted."}

    def _recall(a, c):
        q = (a.get("query") or "").strip()
        items = c.memory.search(q) if q else c.memory.all()
        if not items:
            return {"success": True, "output": "Nothing saved about that."}
        return {"success": True, "output": "\n".join(f"[{i['id']}] {i['text']}" for i in items[:15])}

    def _forget(a, c):
        try:
            gone = c.memory.remove(a.get("what", ""))
        except ValueError as e:
            return {"success": False, "error": str(e)}
        return ({"success": True, "output": "Forgot: " + "; ".join(i["text"] for i in gone)} if gone
                else {"success": False, "error": "I don't have a saved note matching that."})

    add("remember", "Save a lasting fact about the user to long-term memory: names, contacts, email addresses, "
        "accounts, preferences, routines, deadlines. Call it whenever they share such a fact or say 'remember'. "
        "Never save passwords, OTPs or card numbers.",
        {"fact": S("One short, self-contained sentence, e.g. 'Nidhi is a classmate; WhatsApp contact name: Nidhi N'"),
         "category": S("person, contact, account, preference, routine, project or general",
                       ["person", "contact", "account", "preference", "routine", "project", "general"])},
        ["fact"], _remember)
    add("recall", "Search saved memory (empty query lists everything).",
        {"query": S("What to look for")}, [], _recall)
    add("forget", "Delete saved memory notes about something, or by id.",
        {"what": S("Words identifying the note, or its id")}, ["what"], _forget)
    return tools
