import os


def browser_for(p):
    return p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
