"""The menu of the Windows zip. nbt-wireless.bat starts it with the Python that is in the zip; install.py does all the work.

  nbt-wireless.bat                       the menu
  nbt-wireless.bat --port 22             the menu; these options go with every command
  nbt-wireless.bat install --touchpad    one command with its options, as install.py takes them (nbt-wireless.bat --help)

The NBT's password is asked for once and kept in memory only, until the window is closed."""
import getpass, os, sys
sys.dont_write_bytecode = True
import install
try: import msvcrt
except ImportError: msvcrt = None                     # only the tests run this elsewhere

HELP = "https://github.com/aurimelisprojects/nbt-wireless/blob/main/docs/TROUBLESHOOTING.md"
ITEMS = (("check", "only reads: can it be installed?"),
         ("install", "makes a backup on this computer, then copies the files. Asks first"),
         ("start", "starts it now, until the next restart of the car"),
         ("enable", "from now on it starts by itself after every restart"),
         ("status", "is it installed, does it run, what is it waiting for"),
         ("logs", "copies the logs to this computer (private: do not publish them)"),
         ("stop", "stops it now"),
         ("disable", "stops it now, and no automatic start any more"),
         ("uninstall", "removes everything of ours. Asks first"))
# after a command that worked: what now, and the command that the menu points at
NEXT = {"check": ("Everything needed is there. Next: 2 (Install).", "install"),
        "install": ("Next: 3 (Start).", "start"),
        "start": ("Now wait for CarPlay or Android Auto on the car's screen. Nothing comes? 5 (Status)\n"
                  "  says what it is waiting for.\n"
                  "  When it has worked for a while: 4 (Enable). WITHOUT IT, NOTHING COMES AFTER A\n"
                  "  RESTART OF THE CAR.", "enable"),
        "enable": ("Done: you can close this window and unplug the ENET cable.", None),
        "stop": ("To update: 2 (Install), 3 (Start), 4 (Enable).", None),
        "disable": ("Unplug the Wi-Fi adapter. 4 (Enable) switches the automatic start on again.", None),
        "uninstall": ("Unplug the Wi-Fi adapter.", None)}


def clipboard():
    """the first line of the text in the clipboard"""
    import ctypes
    from ctypes import c_void_p
    u, k = ctypes.WinDLL("user32"), ctypes.WinDLL("kernel32"); u.GetClipboardData.restype = k.GlobalLock.restype = c_void_p
    u.OpenClipboard.argtypes = k.GlobalLock.argtypes = k.GlobalUnlock.argtypes = [c_void_p]
    if not u.OpenClipboard(None): return ""
    try:
        h = u.GetClipboardData(13); p = k.GlobalLock(h) if h else None      # 13: CF_UNICODETEXT
        if not p: return ""
        try: return (ctypes.wstring_at(p).strip().splitlines() or [""])[0]
        finally: k.GlobalUnlock(h)
    finally: u.CloseClipboard()


def read_password(prompt):
    """like getpass, but a * for every character, and Ctrl+V pastes: getpass takes it for a character in an old console window"""
    if not msvcrt or not sys.stdin.isatty(): return getpass.getpass(prompt).strip()
    print(prompt, end="", flush=True); s = ""
    while True:
        c = msvcrt.getwch()
        if c in "\r\n": print(flush=True); return s.strip()
        if c == "\x03": raise KeyboardInterrupt
        if c in "\0\xe0": msvcrt.getwch(); continue   # an arrow or another key without a character
        if c == "\b": new = s[:-1]
        elif c == "\x16": new = s + clipboard()
        else: new = s + c if c >= " " else s
        print("\b \b" * (len(s) - len(new)) + "*" * (len(new) - len(s)), end="", flush=True); s = new


class Menu:
    def __init__(self, options=(), password=read_password): self.options, self.password, self.next = list(options), password, "check"

    def call(self, command):
        """install.py with this command; did it work?"""
        while True:
            if not os.environ.get("NBT_PASSWORD"):    # where nbt_ssh.py looks for it; only this process has it
                print("  The root password of the NBT, the one you use for SSH. Ctrl+V or a right-click pastes.")
                p = self.password("  Password: ")
                if not p: print("  No password: nothing was done."); return False
                os.environ["NBT_PASSWORD"] = p
            sys.argv = ["install.py", command] + self.options
            try: return install.main() == 0
            except SystemExit as e:
                if isinstance(e.code, str): print("\n  " + e.code)
                if "refused the password" not in str(e.code):
                    if "no connection" in str(e.code): print("  Cable just plugged in, or the ignition just switched on? Wait a minute and try again.")
                    return False
                del os.environ["NBT_PASSWORD"]; print("  Try again, or press Enter without a password to go back.\n")

    def do(self, command):
        print("\n--- %s ---\n" % command.capitalize())
        try: good = self.call(command)
        except KeyboardInterrupt: good = False; print("\n  Stopped by you." + (" Choose the same again to finish it." if command in ("install", "uninstall") else ""))
        except Exception as e: good = False; print("\nPROBLEM: %s: %s" % (e.__class__.__name__, e))      # the connection broke inside the SSH library
        if good:
            text, self.next = NEXT.get(command, ("", self.next))
            if text: print("\n  " + text)
        else: print("\n  Not done, or not as it should be: the reason is above. What to do:\n  " + HELP)

    def show(self):
        print("\n  nbt-wireless %s\n" % install.local("src/controller/VERSION").decode().strip())
        for i, (c, text) in enumerate(ITEMS, 1): print("  %s %d  %-10s %s" % ("->" if c == self.next else "  ", i, c.capitalize(), text))
        print("     0  Exit\n")

    def run(self):
        print("\n  Before you start: park the car, connect the ENET cable, switch the ignition on.\n"
              "  Unplug the phone's cable and put the Wi-Fi adapter in its place. CarPlay or\n"
              "  Android Auto must already have worked over the cable (nbt-aacp).")
        names = {str(i): c for i, (c, _) in enumerate(ITEMS, 1)}
        try:
            while True:
                self.show(); a = input("  Type a number and press Enter: ").strip().lower(); a = names.get(a, a)
                if a in ("0", "exit"): return 0
                if a not in names.values(): print("\n  Only the numbers 0 to %d." % len(ITEMS)); continue
                self.do(a); input("\n  Press Enter for the menu ")
        except (EOFError, KeyboardInterrupt): print(); return 0


def main():
    for f in (sys.stdout, sys.stderr): f.reconfigure(errors="replace")
    a = sys.argv[1:]
    return install.main() if any(x in install.COMMANDS or x in ("-h", "--help") for x in a) else Menu(a).run()


if __name__ == "__main__": sys.exit(main())
