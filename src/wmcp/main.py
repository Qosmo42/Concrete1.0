import sys


def main():
    a = sys.argv[1:]
    from . import core
    try:
        if "--serve" in a and "--quiet" in a:
            return core.run_server()
        if "--serve" in a:
            from . import status
            return status.start_window()
        if "--stop" in a:
            from . import status
            return status.stop_window()
        from .wizard import Wizard
        Wizard(mode="uninstall" if "--uninstall" in a else "info" if "--info" in a else "install").run()
    except Exception as e:  # windowed exe has no console: log it and show the error
        import traceback
        import tkinter
        import tkinter.messagebox as mb
        core.event("ERROR " + traceback.format_exc().replace("\n", " | ")[-500:])
        r = tkinter.Tk()
        r.withdraw()
        mb.showerror("EZ Windows MCP", f"{e}\n\n{traceback.format_exc()[-600:]}")
